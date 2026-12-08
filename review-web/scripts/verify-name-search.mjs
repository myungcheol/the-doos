import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import pg from 'pg';
import {databaseConfig} from '../lib/review-db.js';
import {searchInput,searchPeople} from '../lib/name-search.mjs';

const database='name_search_test_'+randomUUID().replaceAll('-','');
const owner=new pg.Pool(databaseConfig());let db;
try {
  await owner.query('CREATE DATABASE '+database);
  db=new pg.Pool({...databaseConfig(),database});
  for(const file of (await readdir('../db/migrations')).filter(f=>f.endsWith('.up.sql')).sort())
    await db.query(await readFile('../db/migrations/'+file,'utf8'));
  await db.query(await readFile('../tests/fixtures/page-person-schema.sql','utf8'));
  let result=await searchPeople(db,'景吉');
  assert.equal(result.total,2);assert.notEqual(result.people[0].id,result.people[1].id);
  assert.deepEqual(result.people[0].occurrences.map(o=>o.page),['001','002']);
  result=await searchPeople(db,'경길');
  assert.equal(result.total,1);
  assert.deepEqual(result.people[0].readings.map(r=>r.status).sort(),['candidate','confirmed']);
  assert.ok(result.people[0].readings.every(r=>r.matched));
  assert.deepEqual(await searchPeople(db,''),{total:0,people:[]});
  assert.equal((await searchPeople(db,'없는이름')).total,0);
  assert.equal((await searchPeople(db,'%')).total,0);
  const {rows:[lee]}=await db.query("INSERT INTO genealogy.persons(name_hanja) VALUES('李') RETURNING id");
  assert.equal((await searchPeople(db,'李')).people[0].name_hanja,'李');
  await db.query(`INSERT INTO genealogy.person_readings(person_id,name_hanja_snapshot,reading,status,origin,source,source_version)
    VALUES($1,'舊名','예전독음','confirmed','manual','test','test'),
    ($1,'李','거절독음','rejected','manual','test','test'),
    ($1,'李','후보독음','candidate','manual','test','test')`,[lee.id]);
  assert.equal((await searchPeople(db,'예전독음')).total,0);
  assert.equal((await searchPeople(db,'거절독음')).total,0);
  assert.equal((await searchPeople(db,'후보독음')).people[0].readings.find(r=>r.matched).status,'candidate');
  await db.query("INSERT INTO genealogy.persons(name_hanja) SELECT '검색시험' FROM generate_series(1,45)");
  const pages=await Promise.all([1,2,3].map(page=>searchPeople(db,'검색시험',page)));
  assert.deepEqual(pages.map(r=>r.people.length),[20,20,5]);
  assert.equal(new Set(pages.flatMap(r=>r.people.map(p=>p.id))).size,45);
  const last=await searchPeople(db,'검색시험',9);
  assert.equal(last.total,45);assert.equal(last.people.length,0);
  await db.query("INSERT INTO genealogy.person_exclusions(person_id,reason) VALUES($1,'test')",[lee.id]);
  assert.equal((await searchPeople(db,'李')).total,0);
  assert.throws(()=>searchInput(new URLSearchParams({page:'-1'})));
  assert.throws(()=>searchInput(new URLSearchParams({q:'a'.repeat(101)})));
  console.log('PASS hanja, readings, compatibility hanja, homonyms, source links, excluded/stale readings, pagination, literal wildcards, empty query');
}finally{
  if(db){await db.end();await owner.query('DROP DATABASE '+database);}
  await owner.end();
}
