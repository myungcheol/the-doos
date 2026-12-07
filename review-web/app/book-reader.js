'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import ArchiveHeader from './archive-header';
import {useReviewAccount} from './account-status';
import useScanPan from './use-scan-pan';
import {useRouter} from 'next/navigation';

const pathFor = item => `/book/${item.section}/${item.page}`;
const sectionName = {cover:'표지',frontmatter:'앞부분',genealogy:'본문'};

export default function BookReader({pages,index}) {
  const router=useRouter();
  const account=useReviewAccount();
  const pan=useScanPan();
  const current=pages[index], previous=pages[index-1], next=pages[index+1];
  const [section,setSection]=useState(current.section==='cover'?'frontmatter':current.section);
  const [pageInput,setPageInput]=useState(current.section==='cover'?'001':current.page);
  const [zoom,setZoom]=useState(100);
  const [ratio,setRatio]=useState(0.73);
  useEffect(()=>{const saved=Number(sessionStorage.getItem('bookZoom'));if(saved>=50 && saved<=400)setZoom(saved);},[]);
  function changeZoom(value) {setZoom(value);sessionStorage.setItem('bookZoom',String(value));}
  const [imageError,setImageError]=useState(false);
  useEffect(()=>setImageError(false),[current.section,current.page]);
  const selectPage=page => router.push(pathFor(page));
  return <main className="book-reader" onKeyDown={event=>{
    if(['INPUT','SELECT','BUTTON'].includes(event.target.tagName))return;
    if(event.key==='ArrowLeft' && next)selectPage(next);
    if(event.key==='ArrowRight' && previous)selectPage(previous);
  }}>
    <ArchiveHeader active="book" account={account} returnTo={pathFor(current)} page={current.section==='genealogy'?current.page:null}/>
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
      <div className="book-zoom">
        <button disabled={zoom<=50} onClick={()=>changeZoom(zoom-25)} aria-label="축소">−</button>
        <button disabled={zoom>=400} onClick={()=>changeZoom(zoom+25)} aria-label="확대">＋</button>
        <button onClick={()=>changeZoom(100)}>화면 맞춤</button>
        <output>{zoom}%</output>
      </div>
    </header>
    <div className="book-pages pan-surface" key={pathFor(current)} {...pan}>
      {!current.available || imageError ? <div className="book-missing" role="status">
        <h1>{sectionName[current.section]} {current.page}쪽 스캔 없음</h1>
        <p>스캔이 없는 번호입니다. 이전 쪽이나 다음 쪽으로 이동할 수 있습니다.</p>
      </div> : <img draggable={false} onLoad={e=>setRatio(e.currentTarget.naturalWidth/e.currentTarget.naturalHeight)} alt={`${sectionName[current.section]}${current.section==='cover'?'':` ${current.page}쪽`} 스캔`}
        src={`/api/book-image/${current.section}/${current.page}`} onError={()=>setImageError(true)}
        style={{width:`min(${zoom}cqw, ${zoom*ratio}cqh)`}}/>}
    </div>
    <footer className="book-footer">{index+1} / {pages.length}</footer>
  </main>;
}
