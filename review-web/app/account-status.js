'use client';
import {useEffect,useState} from 'react';
import {createAuthClient} from 'better-auth/react';
const client = createAuthClient();

export default function AccountStatus() {
  const [user,setUser] = useState(null), [loading,setLoading] = useState(true), [error,setError] = useState('');
  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const result = await client.getSession();
        if (active) {
          setUser(result.data?.user || null);
          setError(result.error && result.error.status !== 503 ? '로그인 상태 확인 실패' : '');
        }
      } catch {if(active) setError('로그인 상태 확인 실패');}
      finally {if(active) setLoading(false);}
    }
    refresh();
    window.addEventListener('focus',refresh);
    return () => {active=false;window.removeEventListener('focus',refresh);};
  },[]);
  async function logout() {
    setLoading(true);
    try {
      const result = await client.signOut();
      if (result.error) setError('로그아웃 실패');
      else {setUser(null);setError('');}
    } catch {setError('로그아웃 실패');}
    finally {setLoading(false);}
  }
  return <div className="account-status" aria-live="polite">
    <span>{loading ? '로그인 확인 중…' : error || (user ? user.role === 'admin' ? '관리자 로그인 중' : '일반 사용자 로그인 중' : '방문자 · 공개 열람')}</span>
    {user ? <button disabled={loading} onClick={logout}>로그아웃</button> : <a href="/login">관리자 로그인</a>}
    {user?.role === 'admin' && <a href="/edit">인물·부가 정보 편집</a>}
  </div>;
}
