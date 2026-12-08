'use client';
import Link from 'next/link';
import LineageTree from './lineage-tree';
import {useEffect,useState} from 'react';

export function useBookLookup(query) {
  const [state,setState]=useState(null);
  useEffect(()=>{
    if (!query) return;
    const controller=new AbortController();
    fetch('/api/book-people?'+query,{signal:controller.signal,cache:'no-store'}).then(async response=>{
      const data=await response.json();
      if (!response.ok) throw Error(data.error);
      if (!controller.signal.aborted) setState({query,data});
    }).catch(error=>{if(!controller.signal.aborted)setState({query,error:error.message});});
    return ()=>controller.abort();
  },[query]);
  return state?.query===query ? state : {};
}

const kinds={birth:'출생',death:'사망',burial_date:'매장 날짜',burial_note:'묘소',office:'관직',education:'학력',spouse_information:'배우자 정보',general_information:'일반 정보',unclassified:'미분류',ambiguous_event:'사건 미확정',date_unspecified:'날짜'};
const status=value=>value==='confirmed'?'확정':'미검수';
export const personPath=(page,id,occurrence)=>`/book/genealogy/${page}?person=${id}${occurrence ? '&occurrence='+occurrence : ''}`;

function ReviewStatus({value}) {
  return <span className="book-status" data-confirmed={value==='confirmed'}>{status(value)}</span>;
}

function Readings({readings}) {
  const confirmed=readings.find(r=>r.status==='confirmed')?.reading;
  const candidates=readings.filter(r=>r.status==='candidate' && r.reading!==confirmed).map(r=>r.reading);
  return <div className="book-readings">
    {confirmed && <span>확정 독음 <strong>{confirmed}</strong></span>}
    {!!candidates.length && <span>독음 후보 {candidates.join(' · ')}</span>}
    {!confirmed && !candidates.length && <span>독음 미확정</span>}
  </div>;
}

function dateLabel(f) {
  const year=f.gregorian_year ? `서기 ${f.gregorian_year}년` : f.year_text;
  const month=f.month != null ? f.month+'월' : f.month_text;
  const day=f.day != null ? f.day+'일' : f.day_text;
  if (!year && !month && !day) return '';
  const calendar={lunar:'음력',solar:'양력'}[f.calendar];
  return [year,calendar,f.leap_month && '윤달',month,day].filter(Boolean).join(' ');
}

const factOrder={birth:0,death:1,office:2,education:3,burial_date:4,burial_note:5};

function FactTable({facts,label,spouse=false}) {
  const rows=facts.map(f=>{
    const date=dateLabel(f);
    const identityOnly=spouse && f.kind==='spouse_information';
    const summary=f.explanation_manual || (!date && !identityOnly && f.explanation_automatic);
    return {f,date,summary};
  }).filter(row=>row.date || row.summary)
    .sort((a,b)=>(factOrder[a.f.kind] ?? 6) - (factOrder[b.f.kind] ?? 6));
  if (!rows.length) return null;
  return <table className="book-record-table"><caption>{label}</caption><tbody>
    {rows.map(({f,date,summary})=><tr key={f.id}>
      <th scope="row">{kinds[f.kind] || f.kind}</th>
      <td>{date && <strong className="book-date">{date}</strong>}{summary && <div>{summary}</div>}
        <div className="book-record-meta"><ReviewStatus value={f.review_status}/>
          {summary && <span>{f.explanation_manual?'검수 풀이':'자동 풀이 후보'}</span>}
          {!f.subject_person_id && <span>소속 인물 미확정</span>}
        </div>
      </td>
    </tr>)}
  </tbody></table>;
}

function Sources({facts,occurrences,marriageEvidence=[],title}) {
  const additional=marriageEvidence.filter(raw=>!facts.some(f=>f.raw_text===raw));
  if (!facts.length && !occurrences.length && !additional.length) return null;
  return <details className="book-sources">
    <summary>{title} 원문·판독 근거</summary>
    {occurrences.length>0 && <div className="book-source-places"><strong>이름이 기록된 곳</strong>{occurrences.map(o=>
      <div key={o.id}><Link href={personPath(o.page_key,o.person_id,o.id)} scroll={false}>{o.page_key}쪽 · 영역 #{o.id}</Link>
        {' · '}{o.raw_name || '이름 영역'} · {status(o.review_status)}</div>)}</div>}
    {facts.map(f=><section key={f.id} className="book-source-record">
      <strong>{kinds[f.kind] || f.kind}</strong> <ReviewStatus value={f.review_status}/>
      {!f.subject_person_id && <small> · 소속 인물 미확정</small>}
      <p className="book-transcription">{f.raw_text}</p>
      {!!f.evidence.length && <p>판독 근거 · {f.evidence.join(' / ')}</p>}
      {f.year_text && <p>연 표기 · {f.year_text}{!f.gregorian_year && ' · 서기 연도 미확정'}</p>}
      {(f.month_assumed || f.day_assumed) && <p>정렬용 보충 · {[f.month_assumed && '1월',f.day_assumed && '1일'].filter(Boolean).join(' ')}</p>}
      {(dateLabel(f) || f.kind==='spouse_information') && f.explanation_automatic && <p>자동 풀이 후보 · {f.explanation_automatic}</p>}
      {f.page_key && <Link href={f.source_person ? personPath(f.page_key,f.source_person,f.occurrence_id) : `/book/genealogy/${f.page_key}`} scroll={false}>기록 위치 · {f.page_key}쪽</Link>}
    </section>)}
    {additional.map((raw,i)=><p key={i}>혼인 원문 · {raw}</p>)}
  </details>;
}

function Family({lineage,page}) {
  return <section><h3>가족 관계</h3>
    <dl className="book-family">{[['부모',true],['자녀',false]].map(([title,isParent])=>{
      const relatives=lineage.filter(r=>r.is_parent===isParent);
      return <div key={title}><dt>{title}</dt><dd>
        {relatives.length ? relatives.map(r=><div key={r.id} className="book-relative">
          <Link href={personPath(r.page_key || page,r.id,r.occurrence_id)} scroll={false}>{r.name_hanja || r.clan || '이름 미상'} <small>#{r.id}</small></Link>
          <span>{r.relation_type==='birth'?'친생':r.relation_type==='adoptive'?'입양':''}</span><ReviewStatus value={r.review_status}/>
        </div>) : <span className="book-empty">기록 없음</span>}
      </dd></div>;
    })}</dl>
  </section>;
}

export function BookPerson({data,error,page}) {
  return <aside className="book-person" aria-label="인물 상세">
    <header className="book-person-header">
      <Link className="book-person-close" href={'/book/genealogy/'+page} scroll={false}>상세 닫기</Link>
      {data && <>
        <h2>{data.name_hanja || data.clan || '이름 미상'} <small>#{data.id}</small></h2>
        <div className="book-identity"><ReviewStatus value={data.review_status}/>
          {!data.name_hanja && data.clan && <span>개인 이름 미상</span>}<Readings readings={data.readings}/>
        </div>
      </>}
    </header>
    {error ? <p role="alert">{error}</p> : !data ? <p role="status">인물 정보를 불러오는 중…</p> : <>
      <FactTable facts={data.facts} label="본인 생애 기록"/>
      <Sources title="본인" facts={data.facts} occurrences={data.occurrences}/>
      <Family lineage={data.lineage} page={page}/>
      <LineageTree key={data.id} person={data} page={page} personPath={personPath}/>
      <section><h3>배우자</h3>
        {data.marriages.length ? data.marriages.map(m=><section key={m.id} className="book-spouse" aria-label={`배우자 ${m.name_hanja || m.clan || '이름 미상'}`}>
          <header><h4>{m.name_hanja || m.clan || '이름 미상'} <small>#{m.other_id}</small></h4>
            <span>{m.relation_type==='concubine'?(m.selected_is_spouse?'선택 인물이 첩':'첩'):'배우자'}</span></header>
          <div className="book-record-meta"><span>혼인 {status(m.review_status)}</span><span>인물 {status(m.person_status)}</span></div>
          <Readings readings={m.readings}/>
          <FactTable spouse facts={m.facts} label="배우자 생애 기록"/>
          <Sources title="배우자" facts={m.facts} occurrences={m.occurrences} marriageEvidence={m.evidence}/>
        </section>) : <p className="book-empty">등록된 혼인 관계가 없습니다.</p>}
      </section>
    </>}
  </aside>;
}
