import {getAuth, authReady} from '../../../../lib/auth';
import {authorize} from '../../../../lib/authorization.mjs';

export async function GET(request) {
  if (!authReady()) return Response.json({error:'로그인 설정이 필요합니다.'}, {status:503});
  try {
    const result = await authorize(getAuth(), request, {admin:true});
    if (result.response) return result.response;
    return Response.json({userId:result.user.id, role:result.user.role}, {headers:{'Cache-Control':'no-store'}});
  } catch {
    return Response.json({error:'인증 서비스를 사용할 수 없습니다.'}, {status:503});
  }
}
