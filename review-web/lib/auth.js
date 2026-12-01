import pg from 'pg';
import {databaseConfig} from './review-db';
import {createAuth} from './auth-config.mjs';

let auth;
export function authReady() {
  return Boolean(process.env.BETTER_AUTH_URL && process.env.BETTER_AUTH_SECRET);
}
export function getAuth() {
  if (!auth) {
    const database = new pg.Pool({...databaseConfig(), options:'-c search_path=identity,public', max:4, connectionTimeoutMillis:4000});
    database.on('error', error => console.error('Authentication DB error', error.code));
    auth = createAuth(database, process.env);
  }
  return auth;
}
