import {readRelations,saveRelation,reviewMarriage} from './relation-editor.mjs';
import {createHash} from 'node:crypto';
import {personFields,factFields,kinds} from './editor-fields.mjs';
const enums = {status:['pending','confirmed','rejected'],kind:kinds,calendar:['unknown','lunar','solar'],conversion:['not_attempted','resolved','ambiguous','unresolved','conflict']};
export function problem(message,status=400) {return Object.assign(new Error(message),{status});}
function validate(patch,fields) {
  if (!patch || typeof patch!=='object' || Array.isArray(patch) || !Object.keys(patch).length) throw problem('수정값이 필요합니다.');
  for(const [key,value] of Object.entries(patch)) {
    const type=fields[key];
    const valid = enums[type] ? enums[type].includes(value) : type==='text' ? value===null || typeof value==='string' && value.length<=20000
      : type==='integer' ? value===null || Number.isSafeInteger(value) : type==='boolean' ? typeof value==='boolean'
      : type==='nullable_boolean' ? value===null || typeof value==='boolean' : false;
    if(!valid) throw problem(`허용되지 않은 필드 또는 값: ${key}`);
  }
  return patch;
}
export async function personSnapshot(db,id) {
  const {rows:[person]}=await db.query('SELECT * FROM genealogy.persons WHERE id=$1',[id]);
  if(!person) throw problem('인물이 없습니다.',404);
  const {rows:facts}=await db.query('SELECT * FROM genealogy.person_facts WHERE subject_person_id=$1 OR recorded_person_id=$1 ORDER BY id',[id]);
  const {rows:readings}=await db.query('SELECT * FROM genealogy.person_readings WHERE person_id=$1 ORDER BY id',[id]);
  const otherIds=[...new Set(facts.flatMap(f=>[f.subject_person_id,f.recorded_person_id]).filter(value=>value && value!==String(id)))];
  const {rows:related}=await db.query(`SELECT p.id,l.label AS name_hanja,p.name_unknown,
    EXISTS(SELECT FROM genealogy.marriages m WHERE m.review_status<>'rejected' AND ((m.person_id=$1 AND m.spouse_id=p.id)
      OR (m.spouse_id=$1 AND m.person_id=p.id))) AS spouse
    FROM genealogy.persons p JOIN genealogy.person_labels l ON l.id=p.id WHERE p.id=ANY($2::bigint[])`,[id,otherIds]);
  const {rows:exclusions}=await db.query(`SELECT 'person' AS kind,person_id AS id,reason FROM genealogy.person_exclusions WHERE person_id=$1
    UNION ALL SELECT 'fact',fact_id,reason FROM genealogy.fact_exclusions WHERE fact_id=ANY($2::bigint[]) ORDER BY kind,id`,[id,facts.map(f=>f.id)]);
  const relations=await readRelations(db,id);
  const snapshot={person,facts,readings,exclusions,relations};
  const version=createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
  const {rows:history}=await db.query(`SELECT id,table_name,record_id,operation,actor,reason,changed_at,before_value,after_value FROM genealogy.review_history
    WHERE (table_name IN ('persons','person_exclusions') AND record_id=$1)
    OR (table_name IN ('person_facts','fact_exclusions') AND record_id=ANY($2::bigint[]))
    OR (table_name='person_occurrences' AND (after_value->>'person_id'=$1::bigint::text OR before_value->>'person_id'=$1::bigint::text))
    OR (table_name='person_readings' AND record_id=ANY($3::bigint[]))
    OR (table_name='marriages' AND record_id=ANY($4::bigint[]))
    OR (table_name='parent_child' AND record_id=ANY($5::bigint[])) ORDER BY id DESC LIMIT 50`,
    [id,facts.map(f=>f.id),readings.map(r=>r.id),relations.marriages.map(m=>m.id),relations.lineage.map(e=>e.id)]);
  return {...snapshot,related,version,history};
}
// Create a distinct person even when two spouses share a clan designation.
async function linkManualSpouse(db, fact, actor, reason) {
  if (fact.origin !== 'manual' || fact.kind !== 'spouse_information' ||
      fact.review_status === 'rejected' || fact.recorded_person_id !== fact.subject_person_id) return;
  const {rows:[spouse]} = await db.query(
    'INSERT INTO genealogy.persons(name_unknown,review_status,review_locked) VALUES (true,$1,true) RETURNING id',
    [fact.review_status]);
  await db.query("SELECT genealogy.review_values('fact',$1,$2,$3,$4)",
    [fact.id,{subject_person_id:spouse.id},actor,reason]);
  const type = /^妾/.test(fact.raw_text.trim()) ? 'concubine' : 'spouse';
  const {rows:[marriage]} = await db.query(`INSERT INTO genealogy.marriages
    (person_id,spouse_id,relation_type,review_status,review_locked) VALUES ($1,$2,$3,$4,true) RETURNING id`,
    [fact.recorded_person_id,spouse.id,type,fact.review_status]);
  await db.query('INSERT INTO genealogy.marriage_sources(marriage_id,fact_id) VALUES ($1,$2)',[marriage.id,fact.id]);
}

export async function editPerson(db,body,actor) {
  if(!body || body.reason!==undefined && (typeof body.reason!=='string'||body.reason.length>2000)) throw problem('변경 이유는 2000자 이내로 입력하세요.');
  const reason=body.reason?.trim() || '관리자 검수';
  const allowed=['action','personId','factId','patch','reading','version','reason','raw','occurrenceId'];
  if(Object.keys(body).some(k=>!allowed.includes(k))) throw problem('허용되지 않은 요청 필드입니다.');
  const connection=await db.connect();
  try {
    await connection.query('BEGIN');
    // All editor operations serialize, including facts shared by two people.
    await connection.query('SELECT pg_advisory_xact_lock(230023)');
    await connection.query("SELECT set_config('genealogy.actor',$1,true),set_config('genealogy.reason',$2,true)",[actor,reason]);
    let id=body.personId;
    if(body.action==='createPerson') {
      const patch=validate(body.patch,personFields);
      const {rows:[person]}=await connection.query(`INSERT INTO genealogy.persons(name_hanja,name_unknown,review_status,review_locked)
        VALUES ($1,$2,$3,true) RETURNING id`,[patch.name_hanja,patch.name_unknown||false,patch.review_status||'pending']);
      id=person.id;
    } else {
      if(!/^\d{1,19}$/.test(String(id))) throw problem('인물 번호가 올바르지 않습니다.');
      await connection.query('SELECT id FROM genealogy.persons WHERE id=$1 FOR UPDATE',[id]);
      await connection.query('SELECT id FROM genealogy.person_facts WHERE subject_person_id=$1 OR recorded_person_id=$1 ORDER BY id FOR UPDATE',[id]);
      const old=await personSnapshot(connection,id);
      if(body.version!==old.version) throw problem('다른 변경이 있습니다. 다시 불러온 후 수정하세요.',409);
      if(body.action==='saveRelation') {
        await saveRelation(connection,old,body.patch,actor,reason);
      } else if(body.action==='savePerson') {
        const patch=validate(body.patch,personFields);
        await connection.query("SELECT genealogy.review_values('person',$1,$2,$3,$4)",[id,patch,actor,reason]);
        if('name_hanja' in patch && patch.name_hanja!==old.person.name_hanja) {
          await connection.query("UPDATE genealogy.person_readings SET status='candidate' WHERE person_id=$1 AND status='confirmed'",[id]);
        }
      } else if(body.action==='saveFact' || body.action==='createFact') {
        const patch=validate(body.patch,factFields);
        if(Object.keys(patch).some(key=>!['kind','review_status','explanation_manual'].includes(key))) patch.date_details={};
        let factId=body.factId;
        if(body.action==='createFact') {
          if(typeof body.raw!=='string'||!body.raw.trim()||body.raw.length>20000) throw problem('추가할 부가 정보 원문을 입력하세요.');
          if(body.occurrenceId!=null) {
            const occurrence=await connection.query('SELECT id FROM genealogy.person_occurrences WHERE id=$1 AND person_id=$2',[body.occurrenceId,id]);
            if(!occurrence.rowCount) throw problem('선택한 스캔의 인물 위치를 확인하세요.');
          }
          const {rows:[fact]}=await connection.query(`INSERT INTO genealogy.person_facts(subject_person_id,recorded_person_id,kind,raw_text,origin,occurrence_id)
            VALUES ($1,$1,$2,$3,'manual',$4) RETURNING id`,[id,patch.kind,body.raw,body.occurrenceId??null]);
          factId=fact.id;
        } else if(!old.facts.some(f=>f.id===String(factId))) throw problem('이 인물의 정보가 아닙니다.',404);
        await connection.query("SELECT genealogy.review_values('fact',$1,$2,$3,$4)",[factId,patch,actor,reason]);
        const marriage = old.relations.marriages.find(m=>m.fact_ids.includes(String(factId)));
        if (marriage && patch.review_status && marriage.review_status!==patch.review_status) {
          await reviewMarriage(connection,marriage.id,marriage.relation_type,patch.review_status,actor,reason);
        } else if (!marriage && (patch.kind==='spouse_information' || patch.review_status==='confirmed')) {
          const {rows:[fact]}=await connection.query('SELECT * FROM genealogy.person_facts WHERE id=$1',[factId]);
          await linkManualSpouse(connection,fact,actor,reason);
        }
      } else if(body.action==='saveReading') {
        if(typeof body.reading!=='string'||body.reading.length>100) throw problem('독음은 100자 이내로 입력하세요.');
        await connection.query("UPDATE genealogy.person_readings SET status='candidate' WHERE person_id=$1 AND status='confirmed'",[id]);
        if(body.reading.trim()) {
          if(old.person.name_unknown) throw problem('이름 미상 인물에는 독음을 확정할 수 없습니다.');
          await connection.query(`INSERT INTO genealogy.person_readings(person_id,name_hanja_snapshot,reading,status,origin,source,source_version)
            VALUES ($1,$2,$3,'confirmed','manual','reviewer','T023')`,[id,old.person.name_hanja,body.reading.trim()]);
        }
      } else throw problem('지원하지 않는 작업입니다.');
    }
    const snapshot=await personSnapshot(connection,id);
    await connection.query('COMMIT');
    return snapshot;
  } catch(error) {await connection.query('ROLLBACK');throw error;}
  finally {connection.release();}
}
