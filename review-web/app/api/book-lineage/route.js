import {reviewDB} from '../../../lib/review-db';
import {publicLineage} from '../../../lib/book-lineage.mjs';

export async function GET(request) {
  const query=new URL(request.url).searchParams;
  const id=query.get('person'),direction=query.get('direction');
  if (!/^[1-9]\d{0,18}$/.test(id) || BigInt(id)>9223372036854775807n ||
      !['parents','children'].includes(direction)) {
    return Response.json({error:'인물 번호와 탐색 방향을 확인하세요.'},{status:400});
  }
  try {
    const relatives=await publicLineage(reviewDB(),id,direction);
    if (relatives===null) return Response.json({error:'공개된 인물 기록을 찾을 수 없습니다.'},{status:404});
    return Response.json(relatives,{headers:{'Cache-Control':'no-store'}});
  } catch {
    return Response.json({error:'가족 관계를 불러올 수 없습니다. 다시 펼쳐 주세요.'},{status:503});
  }
}
