// Every future mutation must call this before reading a client-supplied actor
// or changing data. Return user.id as the review-history actor.
export async function authorize(auth, request, {admin = false, mutation = false} = {}) {
  if (mutation && request.headers.get('origin') !== new URL(auth.options.baseURL).origin) {
    return {response:Response.json({error:'허용되지 않은 요청 출처입니다.'}, {status:403})};
  }
  const session = await auth.api.getSession({headers:request.headers});
  if (!session) return {response:Response.json({error:'로그인이 필요합니다.'}, {status:401})};
  if (admin && session.user.role !== 'admin') return {response:Response.json({error:'관리자 권한이 필요합니다.'}, {status:403})};
  return {user:session.user, session:session.session};
}
