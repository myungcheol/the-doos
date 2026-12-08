import {reviewDB} from '../../../lib/review-db';
import {searchInput,searchPeople} from '../../../lib/name-search.mjs';

export async function GET(request) {
  let input;
  try {input=searchInput(new URL(request.url).searchParams);}
  catch(error) {return Response.json({error:error.message},{status:400});}
  try {
    return Response.json(await searchPeople(reviewDB(),input.query,input.page),{headers:{'Cache-Control':'no-store'}});
  } catch {
    return Response.json({error:'인물 검색에 실패했습니다. 잠시 후 다시 검색하세요.'},{status:503});
  }
}
