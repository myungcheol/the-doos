export const searchPageSize=20;

export function searchInput(params) {
  const q=params.get('q') || '';
  const page=params.get('page') || '1';
  if (q.length>100 || !/^[1-9]\d{0,5}$/.test(page)) {
    throw new Error('검색어는 100자 이내로 입력하고 페이지 번호를 확인하세요.');
  }
  return {query:q.trim(),page:Number(page)};
}

export async function searchPeople(db,query,page=1) {
  if (!query) return {total:0,people:[]};
  const normalized=query.normalize('NFKC');
  const pattern='%'+normalized.replace(/[\\%_]/g,'\\$&')+'%';
  const {rows:[result]}=await db.query(`WITH matches AS (
    SELECT p.id,p.name_hanja,p.review_status,normalize(p.name_hanja,NFKC) LIKE $1 AS name_match
    FROM genealogy.current_persons p
    WHERE normalize(p.name_hanja,NFKC) LIKE $1 OR EXISTS (
      SELECT FROM genealogy.person_readings r WHERE r.person_id=p.id
      AND r.name_hanja_snapshot=p.name_hanja AND r.status IN ('candidate','confirmed')
      AND normalize(r.reading,NFKC) LIKE $1)
  )
  SELECT (SELECT count(*)::integer FROM matches) AS total,
    COALESCE((SELECT jsonb_agg(result ORDER BY result.id::bigint) FROM (
      SELECT m.id::text,m.name_hanja,m.review_status,m.name_match,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('reading',r.reading,'status',r.status,
          'matched',normalize(r.reading,NFKC) LIKE $1) ORDER BY r.status,r.reading)
          FROM genealogy.person_readings r WHERE r.person_id=m.id AND r.name_hanja_snapshot=m.name_hanja
          AND r.status IN ('candidate','confirmed')),'[]') AS readings,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('id',o.id::text,'page',page.page_key,
          'status',o.review_status,'scan_status',page.scan_status) ORDER BY page.page_key,o.id)
          FROM genealogy.person_occurrences o JOIN genealogy.page_images im ON im.id=o.original_image_id
          JOIN genealogy.pages page ON page.id=im.page_id
          WHERE o.person_id=m.id AND o.review_status<>'rejected' AND page.section='genealogy'),'[]') AS occurrences
      FROM matches m ORDER BY m.id LIMIT $2 OFFSET $3
    ) result),'[]') AS people`,[pattern,searchPageSize,(page-1)*searchPageSize]);
  return result;
}
