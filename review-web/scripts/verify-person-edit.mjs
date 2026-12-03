import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {databaseConfig} from '../lib/review-db.js';
import {editPerson,personSnapshot} from '../lib/person-editor.mjs';
import {reviewRecords} from '../lib/review-records.mjs';
const name='person_edit_test_'+randomUUID().replaceAll('-','');
const owner=new pg.Pool(databaseConfig());let db;
try {
  await owner.query(`CREATE DATABASE ${name}`);
  db=new pg.Pool({...databaseConfig(),database:name});
  for(const f of (await readdir('../db/migrations')).filter(f=>f.endsWith('.up.sql')).sort()) await db.query(await readFile('../db/migrations/'+f,'utf8'));
  await db.query(await readFile('../tests/fixtures/page-person-schema.sql','utf8'));
  let snapshot=await personSnapshot(db,'1');
  const original=snapshot.facts.find(f=>f.occurrence_id);
  const raw=original.raw_text;
  const actor=randomUUID();
  async function save(body) {
    snapshot=await editPerson(db,{personId:snapshot.person.id,version:snapshot.version,reason:'test reason',...body},actor);
    return snapshot;
  }
  const stale=snapshot.version;
  await save({action:'savePerson',patch:{name_hanja:'景甲',review_status:'confirmed'}});
  assert.equal(snapshot.person.name_hanja,'景甲');assert.equal(snapshot.person.review_locked,true);
  assert.equal(snapshot.readings.some(r=>r.status==='confirmed'),false);
  await assert.rejects(editPerson(db,{action:'savePerson',personId:'1',version:stale,reason:'stale',patch:{name_hanja:'stale'}},actor),e=>e.status===409);
  await save({action:'saveReading',reading:'경갑'});
  assert.equal(snapshot.readings.find(r=>r.status==='confirmed').reading,'경갑');
  const reopened=await personSnapshot(db,snapshot.person.id);
  assert.equal(reopened.readings.find(r=>r.status==='confirmed').reading,'경갑');
  const {rows:[occ]}=await db.query('SELECT o.id,im.page_id,r.id AS run_id FROM genealogy.person_occurrences o JOIN genealogy.page_images im ON im.id=o.original_image_id JOIN genealogy.ocr_runs r ON r.image_id=im.id WHERE o.person_id=$1 ORDER BY o.id LIMIT 1',[snapshot.person.id]);
  const {rows:[imp]}=await db.query("INSERT INTO genealogy.page_imports(page_id,run_id,artifact_hash,projection_hash,status,extraction) VALUES ($1,$2,'test','test','applied','{}') RETURNING id",[occ.page_id,occ.run_id]);
  await db.query('INSERT INTO genealogy.import_occurrences VALUES ($1,0,$2)',[imp.id,occ.id]);
  assert.equal((await reviewRecords(db,imp.id))[0].confirmed_reading,'경갑');
  snapshot=await editPerson(db,{personId:snapshot.person.id,version:snapshot.version,action:'saveReading',reading:'경갑'},actor);
  assert.equal(snapshot.history[0].reason,'관리자 검수');
  assert.equal(snapshot.related.some(p=>p.spouse),false);
  await save({action:'saveFact',factId:original.id,patch:{explanation_manual:'정정한 풀이',day:3,day_text:'三日',normalized_day:3,day_assumed:false}});
  const corrected=snapshot.facts.find(f=>f.id===original.id);
  assert.equal(corrected.day,3);assert.equal(corrected.day_assumed,false);assert.equal(corrected.raw_text,raw);
  assert.equal(snapshot.history[0].actor,actor);
  const before=snapshot.version;
  await assert.rejects(save({action:'saveFact',factId:original.id,patch:{month:13}}));
  assert.equal((await personSnapshot(db,'1')).version,before);
  await assert.rejects(save({action:'saveFact',factId:original.id,patch:{raw_text:'overwrite'}}),e=>e.status===400);
  await assert.rejects(save({action:'savePerson',actor:'forged',patch:{name_hanja:'forged'}}),e=>e.status===400);
  await save({action:'saveFact',factId:original.id,patch:{review_status:'rejected'}});
  assert.equal((await db.query('SELECT id FROM genealogy.current_facts WHERE id=$1',[original.id])).rowCount,0);
  await save({action:'saveFact',factId:original.id,patch:{review_status:'confirmed'}});
  assert.equal((await db.query('SELECT id FROM genealogy.current_facts WHERE id=$1',[original.id])).rowCount,1);
  await save({action:'createFact',patch:{kind:'office',explanation_manual:'관직 검수'},raw:'判官'});
  assert.equal(snapshot.facts.at(-1).origin,'manual');
  await save({action:'createPerson',patch:{name_unknown:true,name_hanja:null}});
  assert.equal(snapshot.person.name_unknown,true);
  await save({action:'savePerson',patch:{review_status:'rejected'}});
  assert.equal((await db.query('SELECT id FROM genealogy.current_persons WHERE id=$1',[snapshot.person.id])).rowCount,0);
  async function newPerson(name) {
    const record=await editPerson(db,{action:'createPerson',patch:{name_hanja:name}},actor);
    return record.person.id;
  }
  const [a,b,c,d,e]=await Promise.all(['A','B','C','D','E'].map(newPerson));
  async function relation(personId,patch) {
    const record=await personSnapshot(db,personId);
    return editPerson(db,{action:'saveRelation',personId,version:record.version,patch,reason:'스캔 대조'},actor);
  }
  const marriage={group:'marriages',first:a,second:b,type:'spouse',status:'confirmed'};
  let family=await relation(a,marriage);
  const ab=family.relations.marriages[0].id;
  family=await relation(a,{...marriage,second:c,type:'concubine'});
  assert.equal(family.relations.marriages.length,2);
  assert.deepEqual(family.relations.lineage,[]);
  assert.equal(family.history[0].actor,actor);
  await assert.rejects(relation(a,{...marriage,edgeId:ab,second:c}),err=>err.status===409);
  assert.equal((await personSnapshot(db,a)).relations.marriages[0].review_status,'confirmed');
  family=await relation(b,{...marriage,edgeId:ab,first:d});
  assert.equal(family.relations.marriages.find(m=>m.id===ab).review_status,'rejected');
  const parent={group:'lineage',first:a,second:d,type:'birth',status:'confirmed',traverse:true};
  family=await relation(a,parent);
  const ad=family.relations.lineage[0].id;
  await relation(d,{...parent,first:d,second:e,type:'adoptive'});
  await assert.rejects(relation(e,{...parent,first:e,second:a}),/자기 선조/);
  await relation(a,{...parent,edgeId:ad,first:e,second:a});
  const ancestor=await db.query('SELECT person_id FROM genealogy.parents_of($1)',[a]);
  assert.deepEqual(ancestor.rows,[{person_id:e}]);
  family=await personSnapshot(db,a);
  const ea=family.relations.lineage.find(x=>x.first_id===e);
  await relation(a,{...parent,edgeId:ea.id,first:e,second:a,status:'rejected'});
  assert.equal((await db.query('SELECT * FROM genealogy.parents_of($1)',[a])).rowCount,0);
  let base=await personSnapshot(db,'1');
  const manual=await editPerson(db,{action:'createFact',personId:'1',version:base.version,raw:'金海金氏',
    occurrenceId:occ.id,patch:{kind:'spouse_information',review_status:'confirmed'}},actor);
  const wife=manual.facts.find(f=>f.raw_text==='金海金氏');
  assert.notEqual(wife.subject_person_id,wife.recorded_person_id);
  assert.equal(wife.occurrence_id,occ.id);
  assert.ok(manual.relations.marriages.some(m=>m.second_id===wife.subject_person_id && m.second_name==='金海金氏' && m.review_status==='confirmed'));
  const scan=(await reviewRecords(db,imp.id))[0];
  assert.ok(scan.facts.some(f=>f.id===wife.id && f.subject_name==='金海金氏'));
  const savedSpouse = scan.spouses.find(spouse=>spouse.person_id===wife.subject_person_id);
  assert.equal(savedSpouse.label,'金海金氏');
  assert.equal(savedSpouse.status,'confirmed');
  assert.equal(savedSpouse.visible,true);
  const reopenedWife=await editPerson(db,{action:'saveFact',personId:'1',version:manual.version,factId:wife.id,
    patch:{kind:'spouse_information',review_status:'confirmed'}},actor);
  assert.equal(reopenedWife.relations.marriages.length,manual.relations.marriages.length);
  snapshot=reopenedWife;
  await save({action:'saveFact',factId:wife.id,patch:{review_status:'rejected'}});
  let spouseRow=(await reviewRecords(db,imp.id))[0].spouses.find(row=>row.marriage_id===savedSpouse.marriage_id);
  assert.equal(spouseRow.status,'rejected');
  assert.equal(spouseRow.visible,false);
  assert.equal(spouseRow.source_text,'金海金氏');
  const wifeEdge={group:'marriages',first:'1',second:wife.subject_person_id,edgeId:savedSpouse.marriage_id,type:'spouse'};
  for(const status of ['confirmed','pending','rejected']) {
    const revised=await relation(wife.subject_person_id,{...wifeEdge,status});
    assert.equal(revised.facts.find(f=>f.id===wife.id).review_status,status);
    const [record]=await reviewRecords(db,imp.id);
    assert.equal(record.spouses.find(m=>m.marriage_id===wifeEdge.edgeId).status,status);
    assert.equal(record.facts.find(f=>f.id===wife.id).visible,status!=='rejected');
  }
  console.log('PASS: spouse fact and marriage decisions in both directions');
  console.log('PASS: two marriages, independent lineage, correction rollback, cycle rejection, audit and traversal');
  console.log('PASS: create/edit/reject/restore, readings, dates, raw preservation, audit actor, conflict, validation rollback');
}finally{if(db)await db.end();await owner.query(`DROP DATABASE IF EXISTS ${name}`);await owner.end();}
