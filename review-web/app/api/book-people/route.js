import {reviewDB} from '../../../lib/review-db';
import {peopleOnPage,publicPerson} from '../../../lib/book-people.mjs';

export async function GET(request) {
  const query=new URL(request.url).searchParams;
  const page=query.get('page'), id=query.get('person');
  try {
    if (id===null && /^\d{3}$/.test(page)) return Response.json(await peopleOnPage(reviewDB(),page));
    if (page===null && /^[1-9]\d{0,18}$/.test(id) && BigInt(id)<=9223372036854775807n) {
      const person=await publicPerson(reviewDB(),id);
      if (person) return Response.json(person);
      return Response.json({error:'공개된 인물 기록을 찾을 수 없습니다.'},{status:404});
    }
    return Response.json({error:'쪽 번호 또는 인물 번호를 확인하세요.'},{status:400});
  } catch {
    return Response.json({error:'인물 정보를 불러올 수 없습니다.'},{status:503});
  }
}
