import {reviewDB} from '../../lib/review-db';
import {searchInput,searchPeople,searchPageSize} from '../../lib/name-search.mjs';
import NameSearch from './search';

export const dynamic='force-dynamic';
export const metadata={title:'이름 검색 · 두릉두씨세보'};

export default async function Page({searchParams}) {
  const params=await searchParams;
  let input,result,error;
  try {
    if (Object.values(params).some(value=>typeof value!=='string')) throw Error('검색 조건을 확인하세요.');
    input=searchInput(new URLSearchParams(params));
  } catch(e) {error=e.message;}
  if(input) {
    try {result=await searchPeople(reviewDB(),input.query,input.page);}
    catch {error='인물 검색에 실패했습니다. 잠시 후 다시 검색하세요.';}
  }
  return <NameSearch pageSize={searchPageSize} query={input?.query || ''} page={input?.page || 1} result={result} error={error}/>;
}
