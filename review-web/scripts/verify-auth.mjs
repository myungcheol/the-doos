import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID,randomBytes} from 'node:crypto';
import pg from 'pg';
import {databaseConfig} from '../lib/review-db.js';
import {createAuth,authRequest} from '../lib/auth-config.mjs';
import {setAdmin} from '../lib/admin-account.mjs';
import {authorize} from '../lib/authorization.mjs';

const name = 'auth_test_' + randomUUID().replaceAll('-','');
const owner = new pg.Pool(databaseConfig());
let pool;
try {
  await owner.query(`CREATE DATABASE ${name}`);
  pool = new pg.Pool({...databaseConfig(),database:name,options:'-c search_path=identity,public'});
  await pool.query('CREATE SCHEMA genealogy; CREATE TABLE genealogy.schema_migrations(version integer,description text)');
  await pool.query(await readFile('../db/migrations/010_auth.up.sql','utf8'));
  const password = randomBytes(24).toString('hex');
  const admin = await setAdmin(pool,'admin@example.test',password);
  await assert.rejects(setAdmin(pool,'other@example.test',password));
  const env = {BETTER_AUTH_URL:'http://localhost:3000',BETTER_AUTH_SECRET:randomBytes(32).toString('hex')};
  const auth = createAuth(pool,env);
  async function call(path,body,cookie='',origin=env.BETTER_AUTH_URL) {
    const headers = {'Content-Type':'application/json',origin,cookie};
    const request = new Request(`${env.BETTER_AUTH_URL}/api/auth/${path}`,{method:body ? 'POST':'GET',headers,body:body ? JSON.stringify(body):undefined});
    return auth.handler(authRequest(request,env));
  }
  const signup = await call('sign-up/email',{email:'new@example.test',name:'new',password,role:'admin'});
  assert.ok(signup.status >= 400);
  assert.equal((await call('sign-in/email',{email:'admin@example.test',password:'wrong'})).status,401);
  assert.equal((await call('sign-in/email',{email:'admin@example.test',password},'','https://evil.example')).status,403);
  async function login() {
    const response = await call('sign-in/email',{email:'admin@example.test',password});
    assert.equal(response.status,200,await response.clone().text());
    const cookies = response.headers.getSetCookie();
    assert.ok(cookies.some(c => /httponly/i.test(c) && /samesite=lax/i.test(c)));
    return cookies.map(c => c.split(';')[0]).join('; ');
  }
  let cookie = await login();
  const request = (value=cookie,origin=env.BETTER_AUTH_URL) => new Request(env.BETTER_AUTH_URL+'/api/admin/status',{method:'POST',headers:{cookie:value,origin}});
  assert.equal((await authorize(auth,request(),{admin:true,mutation:true})).user.id,admin);
  assert.equal((await authorize(auth,request(''),{admin:true})).response.status,401);
  assert.equal((await authorize(auth,request('better-auth.session_token=forged'),{admin:true})).response.status,401);
  assert.equal((await authorize(auth,request(cookie,'https://evil.example'),{admin:true,mutation:true})).response.status,403);
  await pool.query("UPDATE identity.users SET role='member' WHERE id=$1",[admin]);
  assert.equal((await authorize(auth,request(),{admin:true})).response.status,403);
  await pool.query("UPDATE identity.users SET role='admin' WHERE id=$1",[admin]);
  assert.equal((await call('sign-out',{},cookie)).status,200);
  assert.equal((await authorize(auth,request(),{admin:true})).response.status,401);
  cookie = await login();
  await pool.query('UPDATE identity.sessions SET "expiresAt"=now()-interval \'1 minute\'');
  assert.equal((await authorize(auth,request(),{admin:true})).response.status,401);
  cookie = await login();
  await setAdmin(pool,'admin@example.test',randomBytes(24).toString('hex'));
  assert.equal((await authorize(auth,request(),{admin:true})).response.status,401);
  let last;
  for(let i=0;i<12;i++) last = await call('sign-in/email',{email:'admin@example.test',password:'wrong'});
  assert.equal(last.status,429);
  await pool.query(await readFile('../db/migrations/010_auth.down.sql','utf8'));
  assert.equal((await pool.query("SELECT 1 FROM pg_namespace WHERE nspname='identity'")).rowCount,0);
  console.log('PASS: admin setup, disabled signup, password login, CSRF, cookie tampering, roles, logout, expiry, password reset, rate limit, rollback');
} finally {
  if (pool) await pool.end();
  await owner.query(`DROP DATABASE IF EXISTS ${name}`);
  await owner.end();
}
