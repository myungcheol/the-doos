'use client';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import Link from 'next/link';
import BookPagePeople from './book-page-people';
import ArchiveHeader from './archive-header';
import {useReviewAccount} from './account-status';
import useScanPan from './use-scan-pan';
import {useRouter,useSearchParams} from 'next/navigation';
import {BookPerson,personPath,useBookLookup} from './book-person';

const pathFor = item => `/book/${item.section}/${item.page}`;
const familyDescription={parent:'선택 인물의 부모',child:'선택 인물의 자녀'};
const sectionName = {cover:'표지',frontmatter:'앞부분',genealogy:'본문'};

export default function BookReader({pages,index}) {
  const router=useRouter();
  const account=useReviewAccount();
  const pan=useScanPan();
  const current=pages[index], previous=pages[index-1], next=pages[index+1];
  const query=useSearchParams();
  const inGenealogy=current.section==='genealogy' && current.available;
  const person=inGenealogy && query.get('person');
  const occurrence=query.get('occurrence');
  const {data:places,error:placesError}=useBookLookup(inGenealogy?'page='+current.page:null);
  const {data:profile,error:profileError}=useBookLookup(person?'person='+encodeURIComponent(person):null);
  const familyRoles=new Map(profile?.lineage.map(r=>[r.id,r.is_parent?'parent':'child']));
  const selectedPlace=places?.find(o=>o.person_id===person && (!occurrence || o.id===occurrence));
  const selectedName=profile?.name_hanja || profile?.clan || selectedPlace?.name_hanja || '이름 미상';
  const reader=useRef(null);
  useLayoutEffect(()=>{
    const shell=reader.current;
    const controls=[...shell.querySelectorAll(':scope > .archive-header, :scope > .book-toolbar')];
    function measure() {
      const occupied=controls.reduce((height,el)=>height+el.getBoundingClientRect().height,0);
      // The table adds page length while the reading area keeps its height.
      shell.style.setProperty('--book-reading-height',Math.max(0,shell.clientHeight-occupied)+'px');
    }
    const observer=new ResizeObserver(measure);
    [shell,...controls].forEach(el=>observer.observe(el));
    measure();
    return ()=>observer.disconnect();
  },[!!places?.length]);
  const activeRect=useRef(null);
  const scanViewport=useRef(null);
  useLayoutEffect(()=>{
    if (!selectedPlace || !activeRect.current || !scanViewport.current) return;
    const viewport=scanViewport.current;
    const frame=viewport.getBoundingClientRect();
    const box=activeRect.current.getBoundingClientRect();
    const right=frame.left+viewport.clientWidth, bottom=frame.top+viewport.clientHeight;
    if (box.left<frame.left) viewport.scrollLeft+=box.left-frame.left;
    else if (box.right>right) viewport.scrollLeft+=box.right-right;
    if (box.top<frame.top) viewport.scrollTop+=box.top-frame.top;
    else if (box.bottom>bottom) viewport.scrollTop+=box.bottom-bottom;
  },[selectedPlace?.id,current.page]);
  function selectPlace(place) {
    router.push(place ? personPath(current.page,place.person_id,place.id) : pathFor(current),{scroll:false});
  }
  const [section,setSection]=useState(current.section==='cover'?'frontmatter':current.section);
  const [pageInput,setPageInput]=useState(current.section==='cover'?'001':current.page);
  const [zoom,setZoom]=useState(100);
  const [ratio,setRatio]=useState(0.73);
  useEffect(()=>{const saved=Number(sessionStorage.getItem('bookZoom'));if(saved>=50 && saved<=400)setZoom(saved);},[]);
  function changeZoom(value) {setZoom(value);sessionStorage.setItem('bookZoom',String(value));}
  const [imageError,setImageError]=useState(false);
  useEffect(()=>setImageError(false),[current.section,current.page]);
  const selectPage=page => router.push(pathFor(page));
  return <main ref={reader} className="book-reader" onKeyDown={event=>{
    if(event.target.closest('.book-person') || ['INPUT','SELECT','BUTTON'].includes(event.target.tagName))return;
    if(event.key==='ArrowLeft' && next)selectPage(next);
    if(event.key==='ArrowRight' && previous)selectPage(previous);
  }}>
    <ArchiveHeader active="book" account={account} returnTo={person ? personPath(current.page,encodeURIComponent(person),occurrence && encodeURIComponent(occurrence)) : pathFor(current)} page={current.section==='genealogy'?current.page:null}/>
    <header className="book-toolbar">
      <h1>족보 열람</h1>
      <nav aria-label="책 이동">
        {previous ? <Link href={pathFor(previous)}>이전 쪽</Link> : <span aria-disabled="true">이전 쪽</span>}
        <strong>{sectionName[current.section]}{current.section==='cover'?'':` ${current.page}쪽`}</strong>
        {next ? <Link href={pathFor(next)}>다음 쪽</Link> : <span aria-disabled="true">다음 쪽</span>}
      </nav>
      <form onSubmit={event=>{
        event.preventDefault();
        if(/^\d{1,3}$/.test(pageInput)) {
          const selected=pages.find(item=>item.section===section && item.page===pageInput.padStart(3,'0'));
          if(selected)selectPage(selected);
        }
      }}>
        <label>구분 <select value={section} onChange={event=>setSection(event.target.value)}>
          <option value="frontmatter">앞부분</option><option value="genealogy">본문</option>
        </select></label>
        <label>쪽 <input aria-label="쪽 번호" value={pageInput} onChange={event=>setPageInput(event.target.value)} inputMode="numeric" pattern="[0-9]{1,3}" maxLength={3} required/></label>
        <button>이동</button>
      </form>
      {!!places?.length && <label>이 쪽의 인물 <select value={selectedPlace?.id || ''} onChange={e=>selectPlace(places.find(o=>o.id===e.target.value))}>
        <option value="">인물 선택</option>
        {places.map(o=><option key={o.id} value={o.id}>{o.name_hanja || '이름 미상'} (#{o.person_id}) · 영역 {o.id}</option>)}
      </select></label>}
      <div className="book-zoom">
        <button disabled={zoom<=50} onClick={()=>changeZoom(zoom-25)} aria-label="축소">−</button>
        <button disabled={zoom>=400} onClick={()=>changeZoom(zoom+25)} aria-label="확대">＋</button>
        <button onClick={()=>changeZoom(100)}>화면 맞춤</button>
        <output>{zoom}%</output>
      </div>
    </header>
    {placesError && <p role="alert">{placesError}</p>}
    <div className={inGenealogy ? 'book-spread with-person':'book-spread'}>
    <section className="book-scan" aria-label="스캔 이미지">
    <div className="book-pages pan-surface" ref={scanViewport} key={pathFor(current)} {...pan}>
      {!current.available || imageError ? <div className="book-missing" role="status">
        <h1>{sectionName[current.section]} {current.page}쪽 스캔 없음</h1>
        <p>스캔이 없는 번호입니다. 이전 쪽이나 다음 쪽으로 이동할 수 있습니다.</p>
      </div> : <div className="book-sheet" style={{width:`min(${zoom}cqw, ${zoom*ratio}cqh)`}}>
        <img draggable={false} onLoad={e=>setRatio(e.currentTarget.naturalWidth/e.currentTarget.naturalHeight)} alt={`${sectionName[current.section]}${current.section==='cover'?'':` ${current.page}쪽`} 스캔`}
        src={`/api/book-image/${current.section}/${current.page}`} onError={()=>setImageError(true)}
        />
        {!!places?.length && <svg className="book-name-overlay" viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="스캔 인물 영역">
          {places.map(o=><rect key={o.id} ref={selectedPlace?.id===o.id ? activeRect : null} role="button" tabIndex={0} aria-label={`${o.name_hanja || '이름 미상'} (#${o.person_id}) · 영역 ${o.id}`}
            data-family={familyRoles.get(o.person_id)} aria-description={familyDescription[familyRoles.get(o.person_id)]}
            aria-pressed={selectedPlace?.id===o.id} x={100*o.box[0]/o.width} y={100*o.box[1]/o.height}
            width={100*(o.box[2]-o.box[0])/o.width} height={100*(o.box[3]-o.box[1])/o.height}
            onClick={()=>selectPlace(o)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectPlace(o);}}}/>)}
        </svg>}
      </div>}
    </div>
    <div className="book-footer" aria-label="스캔 선택 안내">
      {inGenealogy && <div className="book-selection" aria-live="polite">{person ? <>선택 <strong>{selectedName}</strong> <span>#{person}</span></> : '인물 선택 전'}</div>}
      <div className="book-footer-row">
        {inGenealogy && <span className="book-family-legend"><span data-family="selected">선택 인물</span><span data-family="parent">부모</span><span data-family="child">자녀</span></span>}
        <span>책 순서 {index+1} / {pages.length}</span>
      </div>
    </div>
    </section>
    {person && <BookPerson key={person} data={profile} error={profileError} page={current.page}/>}
    {inGenealogy && !person && <aside className="book-person book-person-empty" aria-label="인물 상세">
      <p>스캔의 이름이나 ‘이 쪽의 인물’ 목록에서 인물을 선택하세요.</p>
    </aside>}
    </div>
    {!!places?.length && <BookPagePeople key={pathFor(current)} people={places} page={current.page} selected={person}/>}
  </main>;
}
