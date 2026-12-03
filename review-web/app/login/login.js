'use client';
import {useEffect, useState} from 'react';
import {createAuthClient} from 'better-auth/react';
const client = createAuthClient();

export default function Login({ready, loginURL, returnTo}) {
  const [session,setSession] = useState(null), [loading,setLoading] = useState(ready);
  const [busy,setBusy] = useState(false), [error,setError] = useState('');
  useEffect(() => {
    if (!ready) return;
    let active = true;
    client.getSession().then(result => {
      if (!active) return;
      if (result.error) setError('로그인 상태를 확인할 수 없습니다.');
      else setSession(result.data);
    }).catch(() => {if(active) setError('서버에 연결할 수 없습니다.');})
      .finally(() => {if(active) setLoading(false);});
    return () => {active = false;};
  }, [ready]);
  async function login(event) {
    event.preventDefault(); setBusy(true); setError('');
    const form = new FormData(event.currentTarget);
    try {
      const result = await client.signIn.email({email:form.get('email'),password:form.get('password'),rememberMe:false});
      if (result.error) {
        if (result.error.code === 'INVALID_ORIGIN' || result.error.status === 403) {
          setError('현재 접속 주소가 서버의 로그인 주소와 다릅니다. 아래 로그인 주소로 이동해 주세요.');
        } else if (result.error.status === 429) {
          setError('시도가 너무 많습니다. 잠시 후 다시 시도하세요.');
        } else if (result.error.code === 'INVALID_EMAIL_OR_PASSWORD') {
          setError('로그인에 실패했습니다. 이메일과 비밀번호를 확인하세요.');
        } else {
          setError('인증 서버에 문제가 발생했습니다. 잠시 후 다시 시도하세요.');
        }
      }
      else window.location.replace(returnTo);
    } catch {setError('서버에 연결할 수 없습니다.');}
    finally {setBusy(false);}
  }
  async function logout() {
    setBusy(true); setError('');
    try {
      const result = await client.signOut();
      if (result.error) setError('로그아웃에 실패했습니다.');
      else setSession(null);
    } catch {setError('서버에 연결할 수 없습니다.');}
    finally {setBusy(false);}
  }
  if (!ready) return <p>관리자 로그인 설정을 준비 중입니다. 족보는 계속 열람할 수 있습니다.</p>;
  if (loading) return <p>로그인 상태 확인 중…</p>;
  return <>
    {session ? <section><h2>{session.user.name}</h2>
      <p>권한: {session.user.role === 'admin' ? '관리자' : '일반 사용자'}</p>
      <p>사용자 ID: <code>{session.user.id}</code></p>
      <button disabled={busy} onClick={logout}>로그아웃</button>
    </section> : <form onSubmit={login} className="login-form">
      <label>이메일<input name="email" type="email" autoComplete="username" required disabled={busy}/></label>
      <label>비밀번호<input name="password" type="password" autoComplete="current-password" required maxLength={128} disabled={busy}/></label>
      <button disabled={busy}>{busy ? '로그인 중…' : '로그인'}</button>
      <p>관리자가 미리 등록한 계정만 사용할 수 있습니다.</p>
    </form>}
    {error && <div role="alert"><p>{error}</p>{loginURL && <a href={loginURL}>설정된 로그인 주소로 이동</a>}</div>}
  </>;
}
