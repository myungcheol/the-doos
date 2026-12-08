import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readdir,readFile} from 'node:fs/promises';
import pg from 'pg';
import {databaseConfig} from '../lib/review-db.js';
import {peopleOnPage,publicPerson} from '../lib/book-people.mjs';

const name='book_test_'+randomUUID().replaceAll('-','');
const owner=new pg.Pool(databaseConfig());
let db;
try {
  await owner.query('CREATE DATABASE '+name);
  db=new pg.Pool({...databaseConfig(),database:name});
  for (const file of (await readdir('../db/migrations')).filter(f=>f.endsWith('.up.sql')).sort())
    await db.query(await readFile('../db/migrations/'+file,'utf8'));
  await db.query(await readFile('../tests/fixtures/page-person-schema.sql','utf8'));
  const [place]=await peopleOnPage(db,'001');
  const person=await publicPerson(db,place.person_id);
  assert.deepEqual(person.occurrences.map(o=>o.page_key),['001','002']);
  assert.deepEqual(person.readings.map(r=>r.status).sort(),['candidate','confirmed']);
  assert.ok(person.facts.some(f=>f.day_assumed && f.month_assumed && !f.day_text));
  assert.ok(person.facts.some(f=>f.evidence.length && f.explanation_manual==='검수자 풀이'));
  await db.query(`INSERT INTO genealogy.person_occurrences(person_id,original_image_id,left_px,top_px,right_px,bottom_px)
    SELECT 2,original_image_id,left_px,top_px,right_px,bottom_px FROM genealogy.person_occurrences WHERE id=$1`,[place.id]);
  assert.equal((await peopleOnPage(db,'001')).length,2);
  const {rows:[spouse]}=await db.query('INSERT INTO genealogy.persons(name_unknown) VALUES(true) RETURNING id');
  for (const [id,type] of [['3','spouse'],[spouse.id,'concubine']])
    await db.query('INSERT INTO genealogy.marriages(person_id,spouse_id,relation_type) VALUES($1,$2,$3)',[person.id,id,type]);
  await db.query(`INSERT INTO genealogy.parent_child(parent_id,child_id,method,review_status,in_lineage,relation_type)
    VALUES ($1,2,'manual','confirmed',false,'birth'),($1,3,'manual','rejected',false,'unspecified')`,[person.id]);
  const parent=await publicPerson(db,person.id), child=await publicPerson(db,'2');
  assert.deepEqual(parent.lineage.map(r=>[r.id,r.is_parent,r.review_status]),[['2',false,'confirmed']]);
  assert.deepEqual(child.lineage.map(r=>[r.id,r.is_parent,r.relation_type]),[[person.id,true,'birth']]);
  const family=parent.marriages;
  assert.ok(family[0].facts.some(f=>f.raw_text==='丙午卒'));
  assert.ok(family[1].facts.every(f=>f.subject_person_id===spouse.id));
  assert.ok(parent.facts.every(f=>f.subject_person_id!=='3'));
  assert.deepEqual(family.map(m=>m.relation_type),['spouse','concubine']);
  assert.equal((await publicPerson(db,spouse.id)).name_hanja,null);
  await db.query("INSERT INTO genealogy.person_exclusions(person_id,reason) VALUES($1,'fixture')",[spouse.id]);
  assert.equal(await publicPerson(db,spouse.id),null);
  assert.equal((await publicPerson(db,person.id)).marriages.length,1);
  await db.query("UPDATE genealogy.person_occurrences SET review_status='rejected' WHERE id=$1",[place.id]);
  assert.equal((await peopleOnPage(db,'001')).length,1);
  assert.deepEqual((await publicPerson(db,person.id)).occurrences.map(o=>o.page_key),['002']);
  console.log('PASS public book occurrences, readings, date assumptions, sources, marriages and exclusions');
} finally {
  if(db){await db.end();await owner.query('DROP DATABASE '+name);}
  await owner.end();
}
