import {randomUUID} from 'node:crypto';
import {hashPassword} from 'better-auth/crypto';

// Offline operator command only. Never exposed by an HTTP route.
export async function setAdmin(database, email, password) {
  email = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('올바른 이메일을 입력하세요.');
  if (password.length < 12 || password.length > 128) throw new Error('비밀번호는 12~128자여야 합니다.');
  const hash = await hashPassword(password);
  const connection = await database.connect();
  try {
    await connection.query('BEGIN');
    await connection.query('LOCK TABLE identity.users IN EXCLUSIVE MODE');
    const {rows} = await connection.query("SELECT id,email FROM identity.users WHERE role='admin'");
    if (rows.length && rows[0].email !== email) throw new Error('다른 관리자 계정이 이미 있습니다.');
    let id = rows[0]?.id;
    if (!id) {
      id = randomUUID();
      await connection.query("INSERT INTO identity.users(id,name,email,role) VALUES ($1,'관리자',$2,'admin')", [id,email]);
      await connection.query('INSERT INTO identity.user_accounts(id,"userId","accountId","providerId",password) VALUES ($1,$2,$2,\'credential\',$3)', [randomUUID(),id,hash]);
    } else {
      const result = await connection.query('UPDATE identity.user_accounts SET password=$1,"updatedAt"=now() WHERE "userId"=$2 AND "providerId"=\'credential\'', [hash,id]);
      if (result.rowCount !== 1) throw new Error('관리자 비밀번호 계정이 없습니다.');
      await connection.query('DELETE FROM identity.sessions WHERE "userId"=$1', [id]);
    }
    await connection.query('COMMIT');
    return id;
  } catch (error) {await connection.query('ROLLBACK'); throw error;}
  finally {connection.release();}
}
