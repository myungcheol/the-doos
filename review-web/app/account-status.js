'use client';
import {useEffect,useRef,useState} from 'react';
import {createAuthClient} from 'better-auth/react';
const client = createAuthClient();

export function useReviewAccount() {
  const latest = useRef(0);
  const [user,setUser] = useState(null), [loading,setLoading] = useState(true), [error,setError] = useState('');
  useEffect(() => {
    let active = true;
    async function refresh() {
      const request = ++latest.current;
      try {
        const result = await client.getSession();
        if (active && request===latest.current) {
          setUser(result.data?.user || null);
          setError(result.error && result.error.status !== 503 ? '로그인 상태 확인 실패' : '');
        }
      } catch {if(active && request===latest.current) {setUser(null);setError('로그인 상태 확인 실패');}}
      finally {if(active && request===latest.current) setLoading(false);}
    }
    refresh();
    window.addEventListener('focus',refresh);
    return () => {active=false;window.removeEventListener('focus',refresh);};
  },[]);
  async function logout() {
    ++latest.current;
    setLoading(true);
    try {
      const result = await client.signOut();
      if (result.error) setError('로그아웃 실패');
      else {++latest.current;setUser(null);setError('');}
    } catch {setError('로그아웃 실패');}
    finally {setLoading(false);}
  }
  return {user,loading,error,logout,isAdmin:user?.role==='admin'};
}

export default function AccountStatus({account,returnTo}) {
  const {user,loading,error,logout,isAdmin} = account;
  return <div className="account-status" aria-live="polite">
    <span>{loading ? '로그인 확인 중…' : error || (user ? user.role === 'admin' ? '관리자 로그인 중' : '일반 사용자 로그인 중' : '방문자 · 공개 열람')}</span>
    {user ? <button disabled={loading} onClick={logout}>로그아웃</button> : <a href={`/login?returnTo=${encodeURIComponent(returnTo)}`}>관리자 로그인</a>}
    {isAdmin && <a href="/edit">전체 인물 검색·추가</a>}
  </div>;
}
