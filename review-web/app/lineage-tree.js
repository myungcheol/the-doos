'use client';
import Link from 'next/link';
import {useEffect,useId,useRef,useState} from 'react';
import useScanPan from './use-scan-pan';

const labels={parents:'부모',children:'자녀'};

export default function LineageTree({person,page,personPath}) {
  const dialog=useRef(null);
  const viewport=useRef(null);
  const titleId=useId();
  const pan=useScanPan('.lineage-canvas');
  const [branches,setBranches]=useState({});
  const tasks=useRef(new Map());
  useEffect(()=>()=>{for(const controller of tasks.current.values())controller.abort();},[]);
  function centerPerson() {
    const area=viewport.current;
    const card=area.querySelector('[data-root=true]');
    const frame=area.getBoundingClientRect(),box=card.getBoundingClientRect();
    area.scrollLeft+=box.left+box.width/2-frame.left-area.clientWidth/2;
    area.scrollTop+=box.top+box.height/2-frame.top-area.clientHeight/2;
  }
  async function expand(id,direction) {
    const key=direction+':'+id;
    if (tasks.current.has(key)) return;
    if (branches[key]?.relatives) {
      setBranches(previous=>({...previous,[key]:{...previous[key],open:!previous[key].open}}));
      return;
    }
    const controller=new AbortController();
    tasks.current.set(key,controller);
    setBranches(previous=>({...previous,[key]:{open:true,loading:true}}));
    try {
      const response=await fetch('/api/book-lineage?person='+id+'&direction='+direction,{signal:controller.signal,cache:'no-store'});
      const relatives=await response.json();
      if (!response.ok) throw Error(relatives.error);
      if (!controller.signal.aborted) setBranches(previous=>({...previous,[key]:{open:true,relatives}}));
    } catch(error) {
      if (!controller.signal.aborted) setBranches(previous=>({...previous,[key]:{open:true,error:error.message}}));
    } finally {
      tasks.current.delete(key);
    }
  }
  function node(entry, path=[], fromDirection=null) {
    const name=entry.name_hanja || entry.clan || '이름 미상';
    function relatives(direction) {
      return branches[direction+':'+entry.id]?.relatives?.filter(relative=>!path.includes(relative.id) && relative.id!==entry.id) || [];
    }
    function branchList(direction) {
      const branch=branches[direction+':'+entry.id];
      const people=relatives(direction);
      return branch?.open && !!people.length && <ul className={'lineage-children '+direction}>
        {people.map(relative=>node(relative,[...path,entry.id],direction))}
      </ul>;
    }
    function toggle(direction) {
      if (fromDirection && direction!==fromDirection) return null;
      const branch=branches[direction+':'+entry.id];
      const empty=branch?.relatives && !relatives(direction).length;
      const action=branch?.loading ? '불러오는 중' : empty ? (branch.relatives.length ? '이미 표시됨':'기록 없음')
        : branch?.open && !branch.error ? '접기' : '펼치기';
      return <div className={'lineage-control '+direction}>
        <button type="button" disabled={branch?.loading || empty} aria-expanded={!!branch?.open && !empty}
          aria-label={`${name} (#${entry.id}) ${labels[direction]} ${action}`}
          onClick={()=>expand(entry.id,direction)}>
          <span aria-hidden="true">{direction==='parents'?'↑':'↓'}</span> {labels[direction]} {action}
        </button>
        {branch?.error && <p role="alert">{branch.error}</p>}
      </div>;
    }
    return <li key={entry.id} className="lineage-branch">
      {branchList('parents')}
      <div className="lineage-node">
        {toggle('parents')}
        <div className="lineage-card" data-root={entry.id===person.id}>
          {entry.relation_type && <span className="lineage-relation">
            {entry.relation_type==='birth'?'친생':entry.relation_type==='adoptive'?'입양':'구분 미상'}
            {' · '}{entry.review_status==='confirmed'?'확정':'미검수'}
          </span>}
          <div className="lineage-name"><strong>{name}</strong><small>#{entry.id}</small></div>
          {entry.reading && <span className="lineage-reading">{entry.reading}</span>}
          <div className="lineage-links">
            <Link href={personPath(entry.page_key || page,entry.id,entry.occurrence_id)} scroll={false}>상세 보기</Link>
            {entry.page_key ? <Link href={personPath(entry.page_key,entry.id,entry.occurrence_id)} scroll={false}>
              {entry.page_key}쪽{entry.scan_status==='missing'?' · 스캔 누락':''}
            </Link> : <span>스캔 연결 없음</span>}
          </div>
        </div>
        {toggle('children')}
      </div>
      {branchList('children')}
    </li>;
  }
  return <section className="book-lineage" aria-label="선조·후손 탐색">
    <h3>선조·후손 탐색</h3>
    <button type="button" className="lineage-open" aria-haspopup="dialog" onClick={()=>dialog.current.showModal()}>가계도 열기 <span aria-hidden="true">↗</span></button>
    <dialog className="lineage-dialog" ref={dialog} aria-labelledby={titleId}
      onClick={event=>{if(event.target.closest('a'))dialog.current.close();}}>
      <header className="lineage-dialog-header">
        <h2 id={titleId}>{person.name_hanja || person.clan || '이름 미상'} <small>#{person.id}</small> 가계도</h2>
        <div>
          <button type="button" onClick={centerPerson}>선택 인물로</button>
          <button type="button" autoFocus onClick={()=>dialog.current.close()}>닫기</button>
        </div>
      </header>
      <p className="lineage-dialog-help">이름 위에서 부모를, 아래에서 자녀를 펼칩니다. 빈 공간을 끌어 이동할 수 있습니다.</p>
      <div className="lineage-viewport" ref={viewport} {...pan} tabIndex={0} role="region" aria-label="가족 트리">
      <div className="lineage-canvas pan-surface">
      <ul className="lineage-tree">{node({
        ...person,
        reading:person.readings.find(r=>r.status==='confirmed')?.reading,
        ...person.occurrences[0],
        id:person.id,
      })}</ul>
      </div>
    </div>
    </dialog>
  </section>;
}
