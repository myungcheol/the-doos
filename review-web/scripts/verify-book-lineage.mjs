import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readdir,readFile} from 'node:fs/promises';
import pg from 'pg';
import {databaseConfig} from '../lib/review-db.js';
import {publicLineage} from '../lib/book-lineage.mjs';

const database='lineage_book_test_'+randomUUID().replaceAll('-','');
const owner=new pg.Pool(databaseConfig());
let db;
try {
  await owner.query('CREATE DATABASE '+database);
  db=new pg.Pool({...databaseConfig(),database});
  for(const file of (await readdir('../db/migrations')).filter(f=>f.endsWith('.up.sql')).sort())
    await db.query(await readFile('../db/migrations/'+file,'utf8'));
  await db.query(await readFile('../tests/fixtures/page-person-schema.sql','utf8'));
  const ids={};
  for(const name of ['Root','A','B','淑姬','D','E','F','G','Rejected','Excluded','Pending']) {
    const {rows:[person]}=await db.query('INSERT INTO genealogy.persons(name_hanja) VALUES($1) RETURNING id',[name]);
    ids[name]=person.id;
  }
  for(const [parent,child] of [['Root','A'],['A','B'],['A','淑姬'],['B','D'],['D','E'],['淑姬','F'],['淑姬','G'],['A','Rejected'],['A','Excluded']])
    await db.query(`INSERT INTO genealogy.parent_child(parent_id,child_id,method,review_status,in_lineage)
      VALUES($1,$2,'manual',$3,false)`,[ids[parent],ids[child],child==='Rejected'?'rejected':'confirmed']);
  await db.query(`INSERT INTO genealogy.parent_child(parent_id,child_id,method,review_status,in_lineage)
    VALUES($1,$2,'manual','pending',false)`,[ids.A,ids.Pending]);
  await db.query("INSERT INTO genealogy.person_exclusions(person_id,reason) VALUES($1,'fixture')",[ids.Excluded]);
  const relatives=await publicLineage(db,ids.A,'children');
  assert.deepEqual(relatives.map(r=>r.name_hanja),['B','淑姬']);
  assert.deepEqual(relatives.map(r=>r.page_key),[null,null]);
  assert.deepEqual((await publicLineage(db,ids['淑姬'],'children')).map(r=>r.name_hanja),['F','G']);
  let person=ids.E;
  for(const parent of ['D','B','A']) {
    const [entry]=await publicLineage(db,person,'parents');
    assert.equal(entry.id,ids[parent]);person=entry.id;
  }
  person=ids.A;
  for(const child of ['B','D','E']) {
    const entry=(await publicLineage(db,person,'children')).find(r=>r.id===ids[child]);
    assert.ok(entry);person=entry.id;
  }
  // A missing scan cannot have an image or occurrence in the schema.
  // A reviewed relation with no scan evidence still appears as an unlinked node.
  const [unlinked]=await publicLineage(db,ids.D,'children');
  assert.equal(unlinked.occurrence_id,null);assert.equal(unlinked.page_key,null);
  assert.deepEqual(await publicLineage(db,ids.A,'children'),relatives);
  assert.deepEqual(await publicLineage(db,ids.G,'children'),[]);
  assert.equal(await publicLineage(db,ids.Excluded,'parents'),null);
  await assert.rejects(publicLineage(db,ids.A,'invalid'));
  console.log('PASS three generations, siblings, female parent, confirmed links, excluded links, absent scan evidence, repeat lookups');
} finally {
  if(db){await db.end();await owner.query('DROP DATABASE '+database);}
  await owner.end();
}
