import {authReady} from '../../lib/auth';
import Login from './login';

export const dynamic = 'force-dynamic';
function reviewDestination(value) {
  if (typeof value !== 'string' || !value.startsWith('/')) return '/review/001';
  const base = 'https://review.invalid';
  try {
    const url = new URL(value, base);
    const allowed = url.pathname==='/' || url.pathname==='/edit' || url.pathname==='/statistics' || url.pathname==='/search' ||
      /^\/book(?:\/cover\/cover|\/(?:frontmatter|genealogy)\/[0-9]{3})?$/.test(url.pathname) || /^\/review\/[0-9]{3}$/.test(url.pathname);
    return url.origin===base && allowed ? url.pathname + url.search + url.hash : '/review/001';
  } catch {
    return '/review/001';
  }
}

export default async function Page({searchParams}) {
  const returnTo = reviewDestination((await searchParams).returnTo);
  const configuredLogin = process.env.BETTER_AUTH_URL && new URL('/login',process.env.BETTER_AUTH_URL);
  if (configuredLogin) configuredLogin.searchParams.set('returnTo',returnTo);
  return <main className="account-page"><a href={returnTo.startsWith('/edit') ? '/review/001' : returnTo}>← 족보 열람</a><h1>관리자 로그인</h1>
    <p>족보는 로그인 없이 볼 수 있습니다. 자료 검수는 관리자 계정으로 로그인하세요.</p>
    <Login ready={authReady()} returnTo={returnTo} loginURL={configuredLogin?.href}/>
  </main>;
}
