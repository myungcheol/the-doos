import {getAuth, authReady} from '../../../../lib/auth';
import {authRequest} from '../../../../lib/auth-config.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const allowed = new Set(['sign-in/email','get-session','sign-out']);
async function handle(request, {params}) {
  const {all} = await params;
  if (!allowed.has(all.join('/'))) return Response.json({error:'사용하지 않는 인증 기능입니다.'}, {status:404});
  if (!authReady()) return Response.json({error:'관리자 로그인 설정이 아직 준비되지 않았습니다.'}, {status:503});
  try {
    const response = await getAuth().handler(authRequest(request, process.env));
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch {
    return Response.json({error:'인증 서비스를 사용할 수 없습니다.'}, {status:503});
  }
}
export {handle as GET, handle as POST};
