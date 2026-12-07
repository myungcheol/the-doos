'use client';
import {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

export default function RegionOCR({stage, page, corrected, personLabel, importId, record, savedRegion, onRecognized, onEdit}) {
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState(null);
  const [readings, setReadings] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const start = useRef(null);
  const task = useRef(null);
  useEffect(() => () => task.current?.abort(), []);

  useEffect(()=>{
    if (open && savedRegion) {setBox(savedRegion.box);setReadings(savedRegion.readings);}
  },[open,savedRegion]);

  const img = stage.querySelector('img');
  function point(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    const pixel = (offset, length, pixels) => Math.round(Math.max(0, Math.min(1, offset/length)) * pixels);
    return [pixel(event.clientX-rect.left, rect.width, img.naturalWidth),
            pixel(event.clientY-rect.top, rect.height, img.naturalHeight)];
  }
  function updateBox(event) {
    if (start.current?.id !== event.pointerId) return;
    const [x,y] = point(event);
    const [a,b] = start.current.point;
    setBox([Math.min(a,x), Math.min(b,y), Math.max(a,x), Math.max(b,y)]);
  }
  async function recognize() {
    const controller = new AbortController();
    task.current = controller;
    setBusy(true); setError(''); setReadings(null);
    try {
      const response = await fetch('/api/region-ocr/'+page, {
        method:'POST', headers:{'Content-Type':'application/json'}, signal:controller.signal,
        body:JSON.stringify({box, corrected, importId, occurrenceId:record?.occurrence_id, personId:record?.person_id}),
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error);
      if (controller.signal.aborted) return;
      setReadings(result.readings);
      onRecognized(result);
    } catch (err) {
      if (!controller.signal.aborted) setError(err.message);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return <section className="region-ocr">
    <button aria-expanded={open} onClick={() => {
      task.current?.abort(); start.current=null;
      setBox(null); setReadings(null); setError(''); setBusy(false); setOpen(!open);
    }}>{open ? '영역 OCR 닫기' : '영역 OCR'}</button>
    {open && <>
      <p>스캔에서 한 이름이나 세로 한 열을 드래그하세요.</p>
      <p>{personLabel ? `편집 대상 · ${personLabel}` : '판독문을 편집에 쓰려면 먼저 DB에 연결된 인물을 선택하세요.'}</p>
      <button disabled={busy || !box || box[2]<=box[0] || box[3]<=box[1]} onClick={recognize}>
        {busy ? '판독 중…' : '원래 크기와 2배로 판독'}
      </button>
      {error && <p role="alert">{error}</p>}
      {readings && <div className="region-readings" aria-live="polite">{readings.map(({scale,lines}) =>
        <p key={scale}><strong>{scale}배</strong>{' · '}{lines.length ? lines.map(({text,score}) =>
          text+' ('+score.toFixed(2)+')').join(' / ') : '감지된 글자 없음'}</p>
      )}</div>}
      {personLabel && readings?.some(r=>r.lines.length) && <button onClick={()=>{setOpen(false);onEdit();}}>선택한 인물 편집 · 판독문 사용</button>}
      {createPortal(<svg className="region-selection" aria-label="OCR 영역 선택"
        viewBox={`0 0 ${img.naturalWidth || 1} ${img.naturalHeight || 1}`} preserveAspectRatio="none"
        onPointerDown={event=>{
          event.stopPropagation();
          if (busy || !img.naturalWidth || !event.isPrimary || event.button!==0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          start.current={id:event.pointerId,point:point(event)};
          setReadings(null);setError('');updateBox(event);
        }}
        onPointerMove={updateBox}
        onPointerUp={event=>{updateBox(event);if(start.current?.id===event.pointerId) start.current=null;}}
        onPointerCancel={()=>{start.current=null;setBox(null);}}>
        {box && <rect x={box[0]} y={box[1]} width={box[2]-box[0]} height={box[3]-box[1]}
          fill="#1f689933" stroke="#1761b1" strokeWidth="2" vectorEffect="non-scaling-stroke"/>}
      </svg>, stage)}
    </>}
  </section>;
}
