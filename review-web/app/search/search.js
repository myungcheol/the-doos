'use client';
import Link from 'next/link';
import ArchiveHeader from '../archive-header';
import {useReviewAccount} from '../account-status';
import {personPath} from '../book-person';

const searchPath=(q,page)=>'/search?'+new URLSearchParams({q,page:String(page)});

export default function NameSearch({query,page,result,error,pageSize}) {
  const account=useReviewAccount();
  const pages=Math.ceil((result?.total || 0)/pageSize);
  return <>
    <ArchiveHeader active="search" account={account} returnTo={searchPath(query,page)}/>
    <main className="name-search">
      <h1>이름 검색</h1>
      <form action="/search" method="GET" className="name-search-form">
        <label htmlFor="name-query">한자 이름 또는 독음</label>
        <div><input id="name-query" name="q" key={query} defaultValue={query} maxLength={100} required placeholder="예 · 之建, 지건"/>
          <button>검색</button></div>
      </form>
      {error ? <p role="alert">{error}</p> : query && result && <>
        <p className="search-count">‘{query}’ 검색 결과 <strong>{result.total.toLocaleString('ko-KR')}명</strong></p>
        {result.people.length ? <ul className="search-results">{result.people.map(person=><li key={person.id}>
          <header><h2>{person.name_hanja || '이름 미상'} <small>#{person.id}</small></h2>
            <span>{person.review_status==='confirmed'?'확정':'미검수'}</span></header>
          <p className="search-matches">일치 항목 · {[person.name_match && '한자 이름',
            person.readings.some(r=>r.matched && r.status==='confirmed') && '확정 독음',
            person.readings.some(r=>r.matched && r.status==='candidate') && '독음 후보'].filter(Boolean).join(' · ')}</p>
          {!!person.readings.length && <p>{person.readings.map((r,i)=><span key={i} className="search-reading" data-matched={r.matched}>
            {r.reading} <small>{r.status==='confirmed'?'확정':'후보'}</small>
          </span>)}</p>}
          {person.occurrences.length ? <div className="search-places">{person.occurrences.map(o=><Link key={o.id} href={personPath(o.page,person.id,o.id)}>
            본문 {o.page}쪽 · 영역 {o.id}
          </Link>)}</div> : <div className="search-places"><span>연결된 스캔 위치가 없습니다.</span>
            <Link href={personPath('001',person.id)}>인물 상세 보기</Link></div>}
        </li>)}</ul> : <p>{result.total ? '이 페이지에 결과가 없습니다.' : '일치하는 인물을 찾지 못했습니다.'}</p>}
        {pages>1 && <nav className="search-pagination" aria-label="검색 결과 페이지">
          {page>1 && <Link href={searchPath(query,page-1)}>이전</Link>}
          <span>{page} / {pages} 페이지</span>
          {page<pages && <Link href={searchPath(query,page+1)}>다음</Link>}
        </nav>}
      </>}
    </main>
  </>;
}
