'use client';
import {useRef,useState} from 'react';
import {createPortal} from 'react-dom';

const clamp = (n,min,max) => Math.max(min,Math.min(max,n));

export default function OccurrenceEditor({record,run,svg,onSaved,onClose}) {
  const [box,setBox] = useState(record.original_box);
  const [person,setPerson] = useState({id:record.person_id,name:record.person_label});
  const [matches,setMatches] = useState([]), [query,setQuery] = useState('');
  const [busy,setBusy] = useState(false), [message,setMessage] = useState('');
  const drag = useRef(null);
  const width=run.original_width, height=run.original_height;
  const coords=box.map(Number);
  const [l,t,r,b]=coords;
  const valid=box.every(value=>value!=='' && Number.isFinite(Number(value))) && l>=0 && t>=0 && r<=width && b<=height && r>l && b>t;
  const changed=person.id!==record.person_id || coords.some((value,i)=>value!==record.original_box[i]);

  function point(event) {
    // SVG accounts for zoom, scrolling and the image's position in the viewport.
    return new DOMPoint(event.clientX,event.clientY).matrixTransform(svg.getScreenCTM().inverse());
  }
  function begin(event,resize) {
    if (busy || event.button!==0 || drag.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current={point:point(event),coords,resize,id:event.pointerId};
  }
  function move(event) {
    const start=drag.current;
    if (start?.id!==event.pointerId) return;
    const p=point(event), dx=Math.round(p.x-start.point.x), dy=Math.round(p.y-start.point.y);
    const [x,y,endX,endY]=start.coords;
    if (start.resize) {
      setBox([x,y,clamp(endX+dx,Math.min(width,x+1),width),clamp(endY+dy,Math.min(height,y+1),height)]);
    } else {
      const sx=clamp(dx,-x,width-endX), sy=clamp(dy,-y,height-endY);
      setBox([x+sx,y+sy,endX+sx,endY+sy]);
    }
  }
  async function search(event) {
    event.preventDefault();setBusy(true);setMessage('');
    try {
      const response=await fetch('/api/editor?q='+encodeURIComponent(query.trim()));
      const result=await response.json();
      if (!response.ok) throw Error(result.error);
      const people=result.people.filter(p=>p.review_status!=='rejected');
      setMatches(people);
      if (!people.length) setMessage('검색 결과가 없습니다.');
    } catch(error) {setMessage(error.message);} finally {setBusy(false);}
  }
  async function save() {
    setBusy(true);setMessage('');
    try {
      const response=await fetch('/api/editor',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:'saveOccurrence',occurrenceId:record.occurrence_id,importId:run.id,
          version:record.occurrence_version,personId:person.id,box:coords})});
      const result=await response.json();
      if (!response.ok) throw Error(result.error);
      await onSaved();
    } catch(error) {setMessage(error.message);} finally {setBusy(false);}
  }
  return <section className="editor-panel">
    <h3>스캔 영역·인물 연결 편집</h3>
    <p>원본에서 상자를 끌어 이동하고 오른쪽 아래 손잡이로 크기를 바꾸세요. 좌표는 원본 픽셀 기준입니다 ({width} × {height}).</p>
    {svg && valid && createPortal(<g data-area-editor="" style={{pointerEvents:'all',touchAction:'none'}} onPointerMove={move}
      onLostPointerCapture={()=>{drag.current=null;}}>
      <rect aria-label="이름 영역 이동" x={l} y={t} width={r-l} height={b-t} fill="#00800022" stroke="lime" strokeWidth="2"
        style={{cursor:'move',touchAction:'none'}} onPointerDown={event=>begin(event,false)}/>
      <rect aria-label="이름 영역 크기 조정" x={r-5} y={b-5} width="10" height="10" stroke="white" fill="darkgreen"
        style={{cursor:'nwse-resize',touchAction:'none'}} onPointerDown={event=>begin(event,true)}/>
    </g>,svg)}
    <fieldset disabled={busy}>
      <div className="editor-fields">{['왼쪽','위','오른쪽','아래'].map((label,i)=><label key={label}>{label} (px)
        <input type="number" step="any" min="0" max={i%2?height:width} value={box[i]}
          onChange={e=>setBox(box.map((v,j)=>i===j?e.target.value:v))}/></label>)}</div>
      <p>연결할 인물 · {person.id ? (person.name || '이름 미상')+' (#'+person.id+')' : '미연결'}</p>
      <details><summary>다른 인물 찾기</summary>
        <form onSubmit={search}><label>한자 이름 또는 인물 번호<input required value={query} onChange={e=>setQuery(e.target.value)}/></label><button>인물 검색</button></form>
        {matches.map(p=><button key={p.id} aria-pressed={person.id===p.id} onClick={()=>setPerson({id:p.id,name:p.name_hanja})}>{p.name_hanja||'이름 미상'} (#{p.id})</button>)}
        <p>이 위치를 선택할 때 열리는 인물이 바뀝니다. 각 인물의 기존 부가 정보와 가족 관계는 그대로 유지됩니다.</p>
      </details>
      {!valid && <p role="alert">네 좌표와 이미지 경계를 확인하세요.</p>}
      <button disabled={!valid || !changed} onClick={save}>영역·연결 저장</button><button onClick={onClose}>취소</button>
    </fieldset>
    {message && <p role="status">{message}</p>}
  </section>;
}
