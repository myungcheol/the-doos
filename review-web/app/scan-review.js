'use client';
import {useEffect, useRef, useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import ArchiveHeader from './archive-header';
import useScanPan from './use-scan-pan';
import {useReviewAccount} from './account-status';
import OccurrenceEditor from './occurrence-editor';
import Editor from './person-editor';
import RegionOCR from './region-ocr';

const KINDS = {birth:'출생', death:'사망', burial_date:'이장·매장 날짜', burial_note:'묘소 원문',
  office:'관직', education:'학력·과거', general_information:'일반 부가 정보', unclassified:'미분류 원문', spouse_information:'배우자 정보', ambiguous_event:'사건 종류 불확실', date_unspecified:'날짜 (생몰 표지 미확인)'};
const PRECISION = {year:'연', year_month:'연·월', year_month_day:'연·월·일', month:'월만', month_day:'월·일', day:'일만', year_day:'연·일'};

const IMPORT_STATUS = {applied:'최초 적재', equivalent:'동일한 추출', needs_review:'기존 추출과 차이 있음'};
const REVIEW_STATUS = {pending:'미검수',confirmed:'확정',rejected:'거절'};

const reviewTabs = [['current','현재 검수값'],['raw','원문'],['life','생몰'],['spouses','배우자·혼인'],['general','일반정보'],['family','부모·자녀'],['references','다른 쪽 참조']];

function dateSummary(date) {
  const year = date.year_text || '연도 미상';
  const years = date.date_details?.candidate_years || [];
  const statuses = {
    resolved: `서기 ${date.gregorian_year}년`,
    ambiguous: `서기 후보 ${years.join(', ')}년`,
    conflict: '연도와 간지 불일치',
    unresolved: '연도 확인 필요',
  };
  const status = statuses[date.conversion_status] || '서기 미환산';
  return `${year} / ${date.leap_month ? '윤' : ''}${date.month_text || '월 미상'} / ${date.day_text || '일 미상'} (${status})${date.ocr_corrections?.length ? ' · 연도 OCR 보정 후보 포함' : ''}`;
}

const LIFE_KINDS = new Set(['birth', 'death', 'burial_date', 'date_unspecified']);

function InformationItems({items, emptyText, selectedIndex, onSelect}) {
  if (items.length === 0) return <p>{emptyText}</p>;
  return <ol>{items.map(({item, index}) => <li key={index} style={{marginBottom:12}}>
    <button onClick={() => onSelect(index)} aria-pressed={index === selectedIndex}
      style={{fontWeight:index === selectedIndex ? 'bold' : 'normal'}}>{KINDS[item.kind] || item.kind}: {item.raw}</button>
    {item.explanation?.automatic && <div>자동 풀이 후보: {item.explanation.automatic}</div>}
    {item.explanation?.manual && <div>수동 풀이: {item.explanation.manual}</div>}
    {!item.explanation?.automatic && !item.explanation?.manual && <div>한국어 풀이 없음 · 원문 확인 필요</div>}
    {item.date && <div>{dateSummary(item.date)} · 원문 정밀도: {PRECISION[item.date.precision] || item.date.precision}</div>}
    {item.ocr_marker_interpretation && <div>OCR 판독 보정 후보: {item.ocr_marker_interpretation.raw} → {item.ocr_marker_interpretation.interpreted_as} (뒤에 묘소 기록이 이어짐)</div>}
    {item.date && item.warnings?.some(warning => warning === 'date components out of range') && <div>날짜 구성요소를 확인해 주세요.</div>}
  </li>)}</ol>;
}

export default function ScanReview({page, importId, referenceCandidate,initialTab}) {
  const account = useReviewAccount();
  const pan = useScanPan();
  const router = useRouter();
  const [pages, setPages] = useState([]);
  const [data, setData] = useState(null), [error, setError] = useState('');
  const [loading, setLoading] = useState(false), [person, setPerson] = useState(-1);
  const [info, setInfo] = useState(-1), [bands, setBands] = useState(true);
  const [cols, setCols] = useState(false), [variant, setVariant] = useState('original');
  const [itemIndex, setItemIndex] = useState(-1);
  const [childIndex, setChildIndex] = useState(-1);
  const [editFamilyOverlay,setEditFamilyOverlay] = useState(false);
  const [tab, setTab] = useState('life');
  const svgRef = useRef(null);
  const [regionHistory,setRegionHistory] = useState([]);
  const [regionId,setRegionId] = useState(null);
  const [historyError,setHistoryError] = useState('');
  useEffect(()=>{
    setRegionHistory([]); setRegionId(null); setHistoryError('');
    if (!account.isAdmin) return;
    const controller = new AbortController();
    fetch('/api/region-ocr/'+page,{signal:controller.signal}).then(async response=>{
      const rows=await response.json();
      if (!response.ok) throw Error(rows.error);
      if (!controller.signal.aborted) setRegionHistory(previous=>[
        ...previous.filter(p=>!rows.some(r=>r.id===p.id)),...rows
      ]);
    }).catch(e=>{if(!controller.signal.aborted)setHistoryError(e.message);});
    return ()=>controller.abort();
  },[page,account.isAdmin]);
  const [stage,setStage] = useState(null);
  const [imageSize, setImageSize] = useState({width:688, height:948});
  const [zoom, setZoom] = useState(1);
  const [referencePages, setReferencePages] = useState({});
  const [imageError,setImageError] = useState(false), [pageInput,setPageInput] = useState(page);
  const [scanMissing,setScanMissing] = useState(false);
  useEffect(() => { fetch('/api/pages').then(r => {if(!r.ok) throw Error('쪽 목록을 불러올 수 없습니다.');return r.json();}).then(setPages).catch(e=>setError(e.message)); }, []);

  const lookup = useRef(0);
  async function loadPage() {
    const request = ++lookup.current;
    setPageInput(page);setImageError(false);setScanMissing(false);
    setLoading(true); setError(''); setData(null); setReferencePages({}); setPerson(-1); setInfo(-1); setItemIndex(-1); setChildIndex(-1); setVariant('original');
    try {
      const suffix = importId ? '?import=' + importId : '';
      const response = await fetch(`/api/analyze/${page}${suffix}`);
      const result = await response.json();
      if (request !== lookup.current) return;
      if (!response.ok) {setScanMissing(result.code === 'scan_missing');throw Error(result.error);}
      setVariant(result.variant);
      setData(result);
      if (referenceCandidate && result.people.candidates[referenceCandidate-1]) {
        setPerson(referenceCandidate-1);
        setTab(reviewTabs.some(([key])=>key===initialTab) ? initialTab : 'references');
      }
    } catch (e) { if (request === lookup.current) setError(e.message); } finally { if (request === lookup.current) setLoading(false); }
  }
  useEffect(() => { loadPage(); return () => { lookup.current++; }; }, [page, importId, referenceCandidate, initialTab]);
  useEffect(() => {
    const refs = data?.people.page_references || [];
    const targets = [...new Set(refs.filter(ref => ref.status === 'unprocessed').map(ref => ref.target_page))];
    if (targets.length === 0) return;
    let cancelled = false;
    Promise.all(targets.map(async target => {
      try {
        const response = await fetch(`/api/analyze/${String(target).padStart(3,'0')}`);
        const result = await response.json();
        return [target, response.ok ? result : {error:result.error || '대상 쪽 분석 실패'}];
      } catch (error) { return [target, {error:error.message}]; }
    })).then(entries => { if (!cancelled) setReferencePages(Object.fromEntries(entries)); });
    return () => { cancelled = true; };
  }, [data]);

  function rect(b, stroke, key, selected = false) {
    return <rect key={key} x={b[0]} y={b[1]} width={b[2]-b[0]} height={b[3]-b[1]}
      fill={selected ? 'rgba(255,255,0,0.25)' : 'none'} stroke={stroke} strokeWidth={selected ? 3 : 2} />;
  }

  const recordsByIndex = new Map(data?.records.map(row=>[row.candidate_index,row]));
  const record = recordsByIndex.get(person);
  function personNumber(index) {
    const id = recordsByIndex.get(index)?.person_id;
    return id ? '#'+id : '미연결';
  }
  const candidate = person >= 0 ? data?.people.candidates[person] : null;
  const editingArea = account.isAdmin && record && tab==='area';
  const run = data?.runs.find(r=>r.id===data.selected);
  const layout = editingArea ? {width:run.original_width,height:run.original_height} : data?.layout;
  const imageVariant = editingArea ? 'original' : variant;
  const regionKey = JSON.stringify([page, data?.selected, imageVariant, record?.occurrence_id, record?.person_id]);
  const corrected = imageVariant==='corrected' ? run?.sha256 : null;
  const scopedHistory = regionHistory.filter(r=>r.page_key===page && r.corrected_hash===corrected &&
    (r.import_id==null || r.import_id===data?.selected) && r.occurrence_id===(record?.occurrence_id ?? null) &&
    r.person_id===(record?.person_id ?? null));
  const savedRegion = scopedHistory.find(r=>r.id===regionId) || scopedHistory[0];
  const matrix = run?.forward_matrix;
  const originalTransform = matrix && `matrix(${matrix[0]} ${matrix[3]} ${matrix[1]} ${matrix[4]} ${matrix[2]} ${matrix[5]})`;
  const parentRelations = data?.people.parent_candidates?.relations || [];
  const parentEdge = parentRelations.find(edge => edge.child === person);
  const childEdges = parentRelations.filter(edge => edge.parent === person);
  const showFamily = tab==='family' || (account.isAdmin && tab==='edit' && editFamilyOverlay);
  const familyIndices = new Set(childEdges.map(edge=>edge.child));
  if (parentEdge) familyIndices.add(parentEdge.parent);
  const unresolvedParent = data?.people.parent_candidates?.unresolved.find(entry => entry.child === person);
  const crossPageReferences = (data?.people.page_references || []).filter(reference => reference.person === person);
  const bareName = value => value.replace(/^[子女女]/,'').replace(/□/g,'');
  function matchingTarget(reference) {
    const target = referencePages[reference.target_page];
    if (!target?.people) return [];
    return target.people.candidates.map((item,index) => ({item,index})).filter(({item}) => bareName(item.name_text) === bareName(candidate.name_text));
  }
  const activeItem = candidate?.information?.items[itemIndex];
  const selectedRefs = (activeItem?.items?.[childIndex] || activeItem)?.source_refs.map(r => r.region_index) || [];
  const indexedInformation = candidate?.information?.items.map((item, index) => ({item, index})) || [];
  const lifeItems = indexedInformation.filter(({item}) => LIFE_KINDS.has(item.kind));
  const generalItems = indexedInformation.filter(({item}) => item.kind !== 'spouse_information' && !LIFE_KINDS.has(item.kind));
  const imageRatio = imageSize.width / imageSize.height;
  function selectPerson(index) {
    setPerson(index);setInfo(-1);setItemIndex(-1);setChildIndex(-1);setTab('current');
  }
  const lastRefresh = useRef(0);
  async function refreshRecords() {
    const refresh = ++lastRefresh.current;
    const request=lookup.current;
    try {
      const response=await fetch(`/api/analyze/${page}?import=${data.selected}`);
      const result=await response.json();
      if(request!==lookup.current || refresh!==lastRefresh.current)return;
      if(!response.ok)throw Error(result.error);
      setData(previous=>previous?.selected===result.selected ? {...previous,records:result.records} : previous);
      setError('');
    }catch(e){if(request===lookup.current && refresh===lastRefresh.current)setError(`현재 검수값을 불러올 수 없습니다. ${e.message}`);}
  }
  const returnQuery = new URLSearchParams();
  if (data?.selected || importId) returnQuery.set('import',data?.selected || importId);
  if (candidate) {
    returnQuery.set('candidate',String(person+1));
    returnQuery.set('tab',tab==='edit' ? 'current' : tab);
  } else if (!data && referenceCandidate) {
    returnQuery.set('candidate',String(referenceCandidate));
    if (initialTab) returnQuery.set('tab',initialTab);
  }
  const returnTo = `/review/${page}${returnQuery.size ? '?'+returnQuery : ''}`;
  useEffect(()=>{
    if (!account.isAdmin && (tab==='edit' || tab==='area')) setTab('current');
  },[account.isAdmin,tab]);
  return <main className="review-shell">
    <ArchiveHeader active="review" account={account} returnTo={returnTo} page={page}/>
    <header className="review-toolbar">
    <h1>족보 인물 후보 검수</h1>
    <div className="toolbar-controls">
    <select aria-label="스캔 쪽" disabled={loading} value={page} onChange={e => router.push(`/review/${e.target.value}`)}>
      {!pages.includes(page) && <option value={page}>{page}</option>}
      {pages.map(p => <option key={p}>{p}</option>)}
    </select>{' '}
    <form onSubmit={e=>{e.preventDefault();if(/^\d{1,3}$/.test(pageInput)) router.push(`/review/${pageInput.padStart(3,'0')}`);}}>
      <input aria-label="쪽 번호 직접 입력" value={pageInput} onChange={e=>setPageInput(e.target.value)} pattern="[0-9]{1,3}" maxLength={3} inputMode="numeric" required size={3}/>
      <button disabled={loading}>이동</button>
    </form>
    <button onClick={loadPage} disabled={loading}>{loading ? '조회 중…' : '다시 조회'}</button>{' '}
    <label><input type="checkbox" checked={bands} onChange={e => setBands(e.target.checked)}/>단</label>{' '}
    <label><input type="checkbox" checked={cols} onChange={e => setCols(e.target.checked)}/>열</label>
    </div>
    </header>
    <div className="review-workspace">
      <section className="scan-panel" aria-label="스캔 이미지">
    <div className="image-controls">
      <div className="zoom-controls" aria-label="이미지 확대 및 축소">
        <button onClick={() => setZoom(value => Math.max(.5, value-.25))} disabled={zoom <= .5} aria-label="축소">−</button>
        <input aria-label="이미지 배율" type="range" min="50" max="400" step="25" value={zoom*100}
          onChange={event => setZoom(Number(event.target.value)/100)}/>
        <button onClick={() => setZoom(value => Math.min(4, value+.25))} disabled={zoom >= 4} aria-label="확대">＋</button>
        <button onClick={() => setZoom(1)}>화면 맞춤</button>
        <output>{Math.round(zoom*100)}%</output>
      </div>
    {data && <label>저장된 OCR 실행{' '}
      <select value={data.selected} onChange={e => router.push(`/review/${page}?import=${e.target.value}`)}>
        {data.runs.map(r => <option key={r.id} value={r.id}>
          #{r.run_id} · {r.variant === 'deskewed' ? `보정본 ${r.rotation_degrees.toFixed(2)}°` : '원본'} · {IMPORT_STATUS[r.status]}
        </option>)}
      </select>
    </label>}
    </div>
      <div className="scan-frame">
      <div className="scan-viewport pan-surface" {...pan}>
      {scanMissing || imageError ? <div className="scan-placeholder" role="status">
        <h2>{scanMissing ? `${page}쪽 스캔 없음` : `${page}쪽 이미지를 불러올 수 없습니다`}</h2>
        <p>{scanMissing ? '이 쪽은 스캔 파일이 없습니다. 다른 쪽을 선택해 주세요.' : '다시 조회하거나 다른 쪽을 선택해 주세요.'}</p>
      </div> : <div className="scan-canvas">
      <div ref={setStage} className="scan-stage" style={{width:`min(${zoom * 100}cqw, ${zoom * 100 * imageRatio}cqh)`, aspectRatio:imageRatio}}>
        <img draggable={false} key={`${page}-${data?.selected || 'original'}-${imageVariant}`} src={data && imageVariant === 'corrected' && data.correctedUrl ? data.correctedUrl : `/api/image/${page}`}
          onLoad={e => {setImageError(false);setImageSize({width:e.currentTarget.naturalWidth, height:e.currentTarget.naturalHeight});}}
          onError={()=>setImageError(true)}
          style={{display:'block', width:'100%', height:'100%'}} alt={`${page}쪽`}/>
        {data && <svg ref={svgRef} viewBox={`0 0 ${layout.width} ${layout.height}`}
          style={{position:'absolute', inset:0, width:'100%', height:'100%', pointerEvents:'none'}}>
          {!editingArea && <>
          {bands && data.layout.bands.map((b,i) => rect(b.bbox,'red',`b${i}`))}
          {cols && data.layout.bands.flatMap((b,i) => b.columns.map((c,j) => rect(c.bbox,'blue',`c${i}-${j}`)))}
          {data.people.candidates.map((p,i) => {
            const saved = recordsByIndex.get(i)?.original_box;
            const box = saved || p.name_bbox;
            return <g key={i} transform={saved ? originalTransform : undefined} role="button" tabIndex={0}
            className="name-target" aria-label={`${p.name_text} · 단 ${p.band} · ${personNumber(i)} 선택`} aria-pressed={i === person}
            onClick={()=>selectPerson(i)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectPerson(i);}}}
            style={{pointerEvents:'all',cursor:'pointer'}}>
            {rect(box,showFamily && familyIndices.has(i) ? 'magenta' : i === person ? 'lime' : 'orange',`p${i}`)}
            <text className="candidate-number" x={box[0]} y={box[1] >= 17 ? box[1]-3 : box[1]+14} aria-hidden="true">{personNumber(i)}</text>
          </g>;})}
          {candidate?.information_candidates.map((r,i) => rect(r.bbox, i === info || selectedRefs.includes(i) ? 'yellow' : '#00ffff', `info${i}`, i === info || selectedRefs.includes(i)))}
          </>}
        </svg>}
      </div>
      </div>}
      </div>
      </div>
      <p className="scan-caption">{scanMissing ? `${page}쪽 스캔 없음` : imageError ? `${page}쪽 이미지를 불러올 수 없습니다.` : `${page}쪽 · ${imageVariant === 'corrected' ? '보정본' : '원본'} · 이름 영역을 누르면 인물이 선택됩니다. 정보 항목은 노란색으로 강조됩니다.`}</p>
      </section>
      <aside className="review-panel" aria-label="인물 정보 검수">
        {account.isAdmin && historyError && <p role="alert">{historyError}</p>}
        {account.isAdmin && savedRegion && <label className="region-ocr">저장된 영역 OCR
          <select value={savedRegion.id} onChange={e=>setRegionId(e.target.value)}>
            {scopedHistory.map(r=><option key={r.id} value={r.id}>#{r.id} · {r.box.join(', ')} · {r.readings.flatMap(v=>v.lines.map(l=>l.text)).join(' / ') || '감지된 글자 없음'}</option>)}
          </select>
        </label>}
        {account.isAdmin && stage && !editingArea && !imageError && !scanMissing && !loading &&
          <RegionOCR key={regionKey}
            personLabel={record?.person_id && `${record.person_label || '이름 미상'} (#${record.person_id})`}
            importId={data?.selected} record={record} savedRegion={savedRegion}
            onRecognized={row=>{setRegionHistory(prev=>[row,...prev.filter(r=>r.id!==row.id)]);setRegionId(row.id);}}
            onEdit={()=>setTab('edit')} stage={stage} page={page}
            corrected={corrected}/>}
        {error && <pre role="alert" className="review-error">{error}</pre>}
        {!data && !error && <p className="empty-state">{loading ? '저장된 OCR 결과를 불러오는 중입니다.' : '쪽을 선택하세요.'}</p>}
        {data && <>
        <div className="person-picker">
        <h2>인물 후보 {data.people.candidates.length}명</h2>
        {data.people.candidates.length === 0 && <p>저장된 실행에서 인물 후보를 찾지 못했습니다. 스캔과 단·열 영역을 확인하세요.</p>}
        <p>현재 선택: OCR 실행 #{data.runs.find(r=>r.id===data.selected)?.run_id} · {IMPORT_STATUS[data.runs.find(r=>r.id===data.selected)?.status]}</p>
        <select aria-label="검수할 인물" value={person} onChange={e => selectPerson(Number(e.target.value))}>
          <option value={-1}>인물을 선택하세요</option>
          {data.people.candidates.map((p,i) => <option key={i} value={i}>{personNumber(i)} {p.name_text} (단 {p.band})</option>)}
        </select>
        <p>주황: 이름 · 초록: 선택 인물 · 청록: 정보 · 노랑: 선택 정보</p>
        {candidate && <nav className="detail-tabs" aria-label="검수 정보 종류">
          {reviewTabs.map(([key,label]) => <button key={key} aria-pressed={tab === key} onClick={() => {setTab(key); if(key==='spouses') refreshRecords();}}>{label}</button>)}
        </nav>}
        </div>
        {candidate && <div className="person-details"><h3>{record?.person_id ? record.person_label || '이름 미상' : candidate.name_text}{record?.person_id && <> <small>인물 #{record.person_id}</small></>}</h3>
          {record && <p>확정 독음: <strong>{record.confirmed_reading || '미확정'}</strong>
            {!record.confirmed_reading && record.reading_candidates?.length>0 && <> · 후보: {record.reading_candidates.join(', ')}</>}</p>}
          {account.isAdmin && record?.person_id && <div hidden={tab!=='edit'}><Editor key={regionKey} regionReadings={savedRegion?.readings.filter(r=>r.lines.length)} marker={candidate.marker} embedded onFamilyOverlayChange={setEditFamilyOverlay} familyCandidateCount={familyIndices.size} personId={record.person_id} occurrenceId={record.occurrence_id} onSaved={refreshRecords} onClose={()=>setTab('current')}/></div>}
          {editingArea && <OccurrenceEditor key={record.occurrence_id} record={record} run={run} svg={svgRef.current}
            onSaved={async()=>{await refreshRecords();setTab('current');}} onClose={()=>setTab('current')}/>}
          {tab === 'current' && <section>
            {record ? <>
              <p>{record.person_label || '이름 미상'} · {REVIEW_STATUS[record.review_status] || '인물 연결 없음'}
                {record.visible ? '' : ' · 서비스 조회 제외'}</p>
              <p>출현 #{record.occurrence_id} · 출현 {REVIEW_STATUS[record.occurrence_status]}
                {record.review_locked ? ' · 수동 검수값 보호 중' : ''}</p>
              <p>생몰과 배우자·혼인 탭에서도 저장된 DB 값을 확인할 수 있습니다.</p>
              {account.isAdmin && <p><button onClick={()=>{setImageError(false);setTab('area');}}>스캔 영역·인물 연결 편집</button></p>}
              <h4>이 인물의 부가 정보</h4>
              {account.isAdmin && record.person_id && <p><button onClick={()=>setTab('edit')}>선택한 인물 편집</button></p>}
              {record.facts.length ? <ul>{record.facts.map(f => <li key={f.id}>
                {KINDS[f.kind] || f.kind} · {f.raw}{f.explanation && <div>{f.explanation}</div>}
                <div>소속: {f.subject_person_id === record.person_id ? '본인' : f.subject_name || '미확정'} · {REVIEW_STATUS[f.status]}
                  {f.visible ? '' : ' · 서비스 조회 제외'}{f.review_locked ? ' · 수동 검수값 보호 중' : ''}</div>
              </li>)}</ul> : <p>표시할 부가 정보가 없습니다.</p>}
            </> : <p>기존 인물과 대조가 필요한 추출입니다.</p>}
          </section>}
          {candidate.missing_name_characters > 0 && <p>OCR 이름 상자는 더 긴데 글자를 {candidate.missing_name_characters}자 덜 읽었습니다. □는 판독이 필요한 누락 글자입니다.</p>}
          {candidate.lineage_marker && <p>표지: {candidate.lineage_marker} — 아들 계통·후손 라인 (이름과 별도)</p>}
          {candidate.geometry_estimated && <p>옆 열과 합쳐진 OCR 상자를 분할한 후보입니다. 글자별 경계는 추정값이므로 원본과 확인해 주세요.</p>}
          <section hidden={tab !== 'family'}>
            {record && <><h3>현재 계보 연결</h3><p>{record.family.join(' · ') || '탐색에 포함된 연결이 없습니다.'}</p></>}
            <h3>OCR 실행 당시 같은 쪽 부모·자녀 후보</h3>
            <p>자홍색 상자는 관계 후보입니다. 윗단 이름의 OCR 누락이나 잘못된 이름, 페이지 경계 때문에 관계가 틀릴 수 있습니다. 배우자는 자녀의 부모로 자동 추가하지 않습니다.</p>
            <h4>부모 후보</h4>
            {parentEdge ? <p><button onClick={() => {setPerson(parentEdge.parent);setInfo(-1);setItemIndex(-1);setChildIndex(-1);}}>{data.people.candidates[parentEdge.parent].name_text} (단 {data.people.candidates[parentEdge.parent].band})</button> · {parentEdge.method === 'same_column' ? '바로 윗단 같은 열' : '윗단 오른쪽 첫 인물'} · 미검수</p> : <p>{unresolvedParent?.reason === 'upper_band_outside_page' ? '윗단이 이 쪽에 없어 보류' : '윗단 오른쪽에 부모 후보가 없어 보류'} — 다른 쪽 연결은 아직 분석하지 않습니다.</p>}
            <h4>자녀 후보</h4>
            {childEdges.length ? <ul>{childEdges.map(edge => <li key={edge.child}><button onClick={() => {setPerson(edge.child);setInfo(-1);setItemIndex(-1);setChildIndex(-1);}}>{data.people.candidates[edge.child].name_text} (단 {data.people.candidates[edge.child].band})</button> · {edge.method === 'same_column' ? '바로 윗단 같은 열' : '윗단 오른쪽 첫 인물'} · 미검수{edge.warnings.includes('female_marker_requires_review') ? ' · 女 항목 확인 필요' : ''}</li>)}</ul> : <p>같은 쪽에서 찾은 자녀 후보가 없습니다. 자녀가 없다는 뜻은 아닙니다.</p>}
          </section>
          <section hidden={tab !== 'references'}>
            <h3>다른 쪽 인물 참조 후보</h3>
            <p>명시된 上·下 쪽 표지와 대상 쪽 이름만 대조합니다. 같은 이름만으로 전역 인물을 합치지 않으며, 모든 결과는 미검수입니다.</p>
            {crossPageReferences.length === 0 && <p>이 인물 가까이에서 찾은 다른 쪽 참조 표지가 없습니다.</p>}
            <ul>{crossPageReferences.map((reference, index) => {
              const target = referencePages[reference.target_page];
              const matches = matchingTarget(reference);
              const printedReference = reference.interpreted_as || reference.raw.trim().replace(/^F(?=[0-9]{1,3}$)/,'下');
              const correctedReference = printedReference !== reference.raw.trim();
              return <li key={index}>
                <strong>{printedReference}</strong>{correctedReference && <small> (OCR 판독값 {reference.raw})</small>} → {String(reference.target_page).padStart(3,'0')}쪽 · {reference.direction === 'up' ? '위쪽 참조' : '아래쪽 참조'}{reference.ocr_direction_uncertain && !correctedReference ? ' · OCR 방향 판독 확인 필요' : ''}
                {reference.status === 'scan_missing' ? <div>대상 스캔 누락: 연결 보류</div> : !target ? <div>대상 쪽 조회 중…</div> : target.error ? <div>대상 쪽 조회: {target.error}</div> : matches.length === 1 ? <div><Link href={`/review/${String(reference.target_page).padStart(3,'0')}?import=${target.selected}&candidate=${matches[0].index+1}`}>{matches[0].item.name_text} (단 {matches[0].item.band})</Link> · 이름 일치 출현 후보 · 미검수</div> : matches.length > 1 ? <div>대상 쪽에 같은 이름이 {matches.length}개여서 연결 보류</div> : <div>대상 쪽에서 같은 이름을 찾지 못함 — OCR 차이 또는 원본 확인 필요</div>}
              </li>;
            })}</ul>
          </section>
          <section hidden={tab !== 'raw'}><h4>왼쪽 정보 원문 후보</h4>
          <ul>{candidate.information_candidates.map((r,i) => <li key={i}>
            <button onClick={() => {setInfo(i); setItemIndex(-1); setChildIndex(-1);}} aria-pressed={i === info}
              style={{fontWeight:i === info ? 'bold' : 'normal'}}>{r.text} ({r.score.toFixed(2)})</button>
          </li>)}</ul></section>
          {candidate.information && <section hidden={tab !== 'life'}>
            <h3>본인 생몰 정보 · 현재 DB 값</h3>
            <p>관리자가 수정한 날짜는 여기에 표시합니다. 원문은 OCR 판독 당시 그대로 보존합니다.</p>
            {record ? <ul>{record.facts.filter(f=>LIFE_KINDS.has(f.kind) && f.subject_person_id===record.person_id).map(f=><li key={f.id}>
              <strong>{KINDS[f.kind]} #{f.id}</strong>
              <div>연 표기: {f.year_text || '미상'} · 환산 서기: {f.gregorian_year ?? '미환산'}</div>
              <div>월/일 원문: {f.month_text || '미상'} / {f.day_text || '미상'} · 정규화 월/일: {f.normalized_month ?? '미상'} / {f.normalized_day ?? '미상'}
                {f.month_assumed ? ' (월 보충)' : ''}{f.day_assumed ? ' (일 보충)' : ''} · 환산 상태: {f.conversion_status}</div>
              {f.visible ? '' : '서비스 조회 제외'}
            </li>)}</ul> : <p>기존 DB 인물과 연결되지 않은 OCR 실행입니다.</p>}
            <details><summary>OCR 실행 당시 생몰 후보 보기</summary>
            <p>아래는 선택한 OCR 실행의 보존된 판독 결과입니다. 현재 DB 값과 다를 수 있습니다.</p>
            <InformationItems items={lifeItems} emptyText="본인 생몰 정보 후보가 없습니다." selectedIndex={itemIndex}
              onSelect={i => {setItemIndex(i); setInfo(-1); setChildIndex(-1);}}/>
            </details>
          </section>}
          <section hidden={tab !== 'spouses'}>
            <h3>저장된 혼인 관계</h3>
            {!record?.person_id ? <p>이 OCR 후보에 연결된 DB 인물이 없습니다.</p>
              : record.spouses.length ? <ul>{record.spouses.map(spouse => <li key={spouse.marriage_id}>
                <strong>{spouse.label || '이름 미상'}</strong> (#{spouse.person_id}) · {spouse.relation_type === 'concubine'
                  ? (spouse.selected_is_spouse ? '선택 인물이 첩' : '상대가 첩') : '배우자'} · {REVIEW_STATUS[spouse.status]}
                {!spouse.visible && ' · 서비스 조회 제외'}
                {spouse.source_text && <div>배우자 원문 · {spouse.source_text}</div>}
              </li>)}</ul> : <p>저장된 혼인 관계가 없습니다.</p>}
            <details><summary>OCR 실행 당시 배우자·혼인 후보 보기 ({candidate.spouses?.people?.length || 0}명)</summary>
            <p>각 항목은 별도 인물 후보입니다. 본부인 여부는 추정하지 않으며, 친족 정보로 보이는 부분은 보류합니다.</p>
            <ul>{candidate.spouses?.people.map(p => {
              const relation = candidate.spouses.marriages.find(m => m.to === p.id);
              const spouseItemIndex = candidate.information.items.findIndex(i => i.subject?.id === p.id);
              const spouseItem = candidate.information.items[spouseItemIndex];
              return <li key={p.id} style={{marginBottom:12}}>
                <button onClick={() => {setItemIndex(spouseItemIndex);setChildIndex(-1);setInfo(-1);}} aria-pressed={spouseItemIndex === itemIndex}>
                  {relation?.relation_type === 'concubine' ? '첩' : '배우자'} {p.designation_raw}
                </button>
                <div>{candidate.name_text} ↔ {p.designation_raw} · 미검수 혼인 후보</div>
                {spouseItem && <div>배우자 범위 원문: {spouseItem.raw}</div>}
                {spouseItem?.explanation?.automatic && <div>자동 풀이 후보: {spouseItem.explanation.automatic}</div>}
                <ul>{p.information_items.filter(i => i.date).map((i,j) => <li key={j}>{KINDS[i.kind]}: {dateSummary(i.date)}{i.explanation?.automatic && <div>자동 풀이 후보: {i.explanation.automatic}</div>}</li>)}</ul>
                {p.unresolved_items.length > 0 && <div>친족 소속 가능성이 있는 정보 {p.unresolved_items.length}건 보류</div>}
              </li>;
            })}</ul>
            {candidate.spouses?.unresolved_scopes.length > 0 && <p>친족 구간의 배우자 언급 {candidate.spouses.unresolved_scopes.length}건은 혼인 관계로 만들지 않았습니다.</p>}
            </details>
          </section>
          {candidate.information && <section hidden={tab !== 'general'}>
            <h3>일반정보</h3>
            <p>관직·학력·묘소 설명과 아직 분류하지 못한 본인 정보를 표시합니다. 배우자 범위는 이 탭에서 제외합니다.</p>
            <InformationItems items={generalItems} emptyText="일반정보 후보가 없습니다." selectedIndex={itemIndex}
              onSelect={i => {setItemIndex(i); setInfo(-1); setChildIndex(-1);}}/>
          </section>}
        </div>}
      </>}</aside>
    </div>
  </main>;
}
