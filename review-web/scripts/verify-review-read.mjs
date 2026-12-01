import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {databaseConfig} from '../lib/review-db.js';
import {reviewRecords} from '../lib/review-records.mjs';

const name = 'review_read_test_' + randomUUID().replaceAll('-','');
const owner = new pg.Pool(databaseConfig());
let db;
try {
  await owner.query(`CREATE DATABASE ${name}`);
  db = new pg.Pool({...databaseConfig(),database:name});
  for(const file of (await readdir('../db/migrations')).filter(f=>f.endsWith('.up.sql')).sort()) {
    await db.query(await readFile('../db/migrations/'+file,'utf8'));
  }
  await db.query(await readFile('../tests/fixtures/page-person-schema.sql','utf8'));
  const {rows:[occ]} = await db.query(`SELECT o.* FROM genealogy.person_occurrences o
    JOIN genealogy.page_images im ON im.id=o.original_image_id JOIN genealogy.pages p ON p.id=im.page_id
    WHERE p.page_key='001' ORDER BY o.id LIMIT 1`);
  const {rows:[homonym]} = await db.query('SELECT id FROM genealogy.persons WHERE name_hanja=\'景吉\' AND id<>$1',[occ.person_id]);
  const {rows:[other]} = await db.query(`INSERT INTO genealogy.person_occurrences
    (person_id,original_image_id,left_px,top_px,right_px,bottom_px) VALUES ($1,$2,60,20,90,100) RETURNING id`,[homonym.id,occ.original_image_id]);
  const {rows:[run]} = await db.query('SELECT r.id,im.page_id FROM genealogy.ocr_runs r JOIN genealogy.page_images im ON im.id=r.image_id WHERE im.id=$1',[occ.original_image_id]);
  async function addImport(status,hash) {
    const {rows:[row]} = await db.query(`INSERT INTO genealogy.page_imports
      (page_id,run_id,artifact_hash,projection_hash,status,extraction) VALUES ($1,$2,$3,$3,$4,'{}') RETURNING id`,[run.page_id,run.id,hash,status]);
    return row.id;
  }
  const first = await addImport('applied','a');
  await db.query('INSERT INTO genealogy.import_occurrences VALUES ($1,0,$2),($1,1,$3)',[first,occ.id,other.id]);
  let rows = await reviewRecords(db,first);
  assert.equal(rows.length,2);
  assert.equal(rows[0].name_hanja,rows[1].name_hanja);
  assert.notEqual(rows[0].person_id,rows[1].person_id);
  assert.equal(rows[0].occurrence_id,occ.id);
  assert.equal(rows[1].facts.length,0);
  assert.equal(rows[0].facts[0].explanation,'검수자 풀이');
  assert.equal(rows[0].facts[0].subject_person_id,occ.person_id);
  const fact = rows[0].facts[0].id;
  await db.query("SELECT genealogy.review_values('fact',$1,'{\"review_status\":\"rejected\"}','test','incorrect')",[fact]);
  rows = await reviewRecords(db,first);
  assert.equal(rows[0].facts[0].status,'rejected');
  assert.equal(rows[0].facts[0].visible,false);
  assert.equal(rows[0].facts[0].review_locked,true);
  const {rows:[spouse]} = await db.query('SELECT id FROM genealogy.persons WHERE name_unknown');
  await db.query(`INSERT INTO genealogy.person_facts(subject_person_id,recorded_person_id,occurrence_id,kind,raw_text,origin)
    VALUES ($1,$2,$3,'death','配 丙午卒','automatic')`,[spouse.id,occ.person_id,occ.id]);
  rows = await reviewRecords(db,first);
  assert.equal(rows[0].facts[1].subject_person_id,spouse.id);
  assert.notEqual(rows[0].facts[1].subject_person_id,rows[0].person_id);
  const changed = await addImport('needs_review','b');
  assert.deepEqual(await reviewRecords(db,changed),[]);
  const equivalent = await addImport('equivalent','c');
  await db.query('INSERT INTO genealogy.import_occurrences SELECT $1,candidate_index,occurrence_id FROM genealogy.import_occurrences WHERE import_id=$2',[equivalent,first]);
  assert.deepEqual(await reviewRecords(db,equivalent),rows);
  await db.query("SELECT genealogy.review_values('person',$1,'{\"review_status\":\"rejected\"}','test','incorrect')",[occ.person_id]);
  rows = await reviewRecords(db,first);
  assert.equal(rows[0].visible,false);
  assert.equal(rows[0].facts.every(f=>!f.visible),true);
  console.log('PASS: homonyms, occurrences, current values, rejected facts, spouse ownership, separate runs, exclusions');
} finally {
  if(db) await db.end();
  await owner.query(`DROP DATABASE IF EXISTS ${name}`);
  await owner.end();
}
