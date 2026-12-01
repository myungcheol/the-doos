import {authReady} from '../../lib/auth';
import Login from './login';

export const dynamic = 'force-dynamic';
export default function Page() {
  return <main className="account-page"><a href="/">← 족보 열람</a><h1>관리자 로그인</h1>
    <p>족보는 로그인 없이 볼 수 있습니다. 자료 검수는 관리자 계정으로 로그인하세요.</p>
    <Login ready={authReady()} loginURL={process.env.BETTER_AUTH_URL ? new URL('/login',process.env.BETTER_AUTH_URL).href : null}/>
  </main>;
}
