'use client';
import {useEffect,useState} from 'react';
import RelationEditor from './relation-editor';
import {factFields,kinds} from '../lib/editor-fields.mjs';

const labels={kind:'정보 종류',review_status:'검수 상태',explanation_manual:'수동 한국어 풀이 / 판독 정정',year_text:'연 원문',month_text:'월 원문',day_text:'일 원문',month:'월',day:'일',calendar:'달력',leap_month:'윤달',gregorian_year:'환산 서기 연도',normalized_month:'정규화 월',normalized_day:'정규화 일',month_assumed:'월을 1월로 보충',day_assumed:'일을 1일로 보충',conversion_status:'환산 상태'};
const choices={status:[['pending','미검수'],['confirmed','확정'],['rejected','거절 (서비스 제외)']],kind:kinds.map((k,i)=>[k,['출생','사망','매장 날짜','묘소','관직','학력','배우자 정보','일반 정보','미분류','사건 불확실','날짜 미분류'][i]]),calendar:[['unknown','미상'],['lunar','음력'],['solar','양력']],conversion:[['not_attempted','미환산'],['resolved','환산'],['ambiguous','복수 후보'],['unresolved','확인 필요'],['conflict','불일치']]};
const kindLabel=Object.fromEntries(choices.kind);
const datedKinds=new Set(['birth','death','burial_date','date_unspecified','ambiguous_event']);
function InsertReading({text, field, marker, children}) {
  if (!text) return null;
  function insert(event) {
    const fields = event.currentTarget.form.elements;
    const input = fields.namedItem(field);
    let value = text;
    if (field === 'name') {
      if (['子','女','女'].includes(marker) && text.length > 1 &&
          text[0].normalize('NFKC') === marker.normalize('NFKC')) value = text.slice(1);
      fields.namedItem('unknown').checked = false;
    }
    input.value = value;
    input.focus();
  }
  return <button type="button" onClick={insert}>{children}</button>;
}

function FactForm({fact,submit,busy,person,related,marriage,ocrText}) {
  const [kind,setKind]=useState(fact?.kind||'general_information');
  const hasDate=datedKinds.has(kind);
  const subject=related?.find(p=>p.id===fact?.subject_person_id);
  const subjectLabel=fact?.subject_person_id===person?.id ? '본인' : subject?.spouse ? `배우자${subject.name_hanja ? ` ${subject.name_hanja}` : ' (이름 미상)'}` : subject?.name_hanja || '다른 인물';
  return <form onSubmit={e=>{e.preventDefault();const form=new FormData(e.currentTarget),patch={};
    for(const [key,type] of Object.entries(factFields)) {
      if(!hasDate && !['kind','review_status','explanation_manual'].includes(key)) continue;
      const value=form.get(key);
      patch[key]=type==='boolean' ? value==='on' : type==='nullable_boolean' ? value==='' ? null : value==='true' : type==='integer' ? value==='' ? null : Number(value) : value==='' ? null : value;
    }
    submit({action:fact ? 'saveFact':'createFact',factId:fact?.id,patch,...(!fact?{raw:form.get('raw')}:{})});}}>
    {fact ? <p>원문 (보존): {fact.raw_text}<br/>이 정보의 주인: {subjectLabel} · 기록된 곳: {person?.name_hanja||'이름 미상'} 옆</p> : <label>추가 원문<textarea name="raw" required maxLength={20000}/></label>}
    {!fact && <InsertReading field="raw" text={ocrText}>추가 원문에 판독문 넣기</InsertReading>}
    {['basic',...(hasDate?['date']:[])].map(group=><details key={group} open={group==='basic'}><summary>{group==='basic'?'분류·풀이':'생몰·날짜 상세'}</summary>{group==='date' && <p>원문에 적힌 연도 표기는 연 원문에, 연호·간지를 대조해 확정한 서기는 환산 서기 연도에 입력하세요. 없는 월·일을 정렬용으로 1로 넣었다면 보충 체크를 유지하세요. 보충된 1월·1일은 실제 생일이 아닙니다.</p>}<div className="editor-fields">{Object.entries(factFields).filter(([key])=>group==='basic' ? ['kind','review_status','explanation_manual'].includes(key) : !['kind','review_status','explanation_manual'].includes(key)).map(([key,type])=><label key={key}>{marriage && key==='review_status' ? '혼인 검수 상태' : labels[key]}
      {choices[type] ? <select name={key} defaultValue={fact?.[key] || {kind:'general_information',review_status:'pending',calendar:'unknown',conversion_status:'not_attempted'}[key]} onChange={key==='kind'?e=>setKind(e.target.value):undefined}>{choices[type].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>
      : type==='boolean' ? <input name={key} type="checkbox" defaultChecked={fact?.[key]||false}/>
      : type==='nullable_boolean' ? <select name={key} defaultValue={fact?.[key]==null?'':String(fact[key])}><option value="">미상</option><option value="true">윤달</option><option value="false">평달</option></select>
      : <input name={key} type={type==='integer'?'number':'text'} defaultValue={fact?.[key]??''} maxLength={20000}/>}
    </label>)}</div></details>)}
    {fact && <InsertReading field="explanation_manual" text={ocrText}>판독 정정에 판독문 넣기</InsertReading>}
    {marriage && <p>혼인 #{marriage.id}의 검수 상태는 관계 탭과 공유합니다. 이 혼인에 연결된 배우자 원문 {marriage.fact_ids.length}건에 같은 결정을 적용합니다.</p>}
    {!fact && kind==='spouse_information' && <p>저장하면 새 배우자 인물과 혼인 관계가 함께 등록됩니다. 기존 인물과 연결하려면 관계 탭을 이용하세요.</p>}
    <button disabled={busy}>정보 저장</button>
    {fact && <button type="button" disabled={busy} onClick={()=>submit({action:'saveFact',factId:fact.id,patch:{review_status:'rejected'}})}>{marriage?'혼인 거절':'정보 삭제 (거절)'}</button>}
  </form>;
}
export default function Editor({personId, occurrenceId, onSaved, onClose, onFamilyOverlayChange, familyCandidateCount, regionReadings, marker, embedded=false}) {
  const [data,setData]=useState(null),[people,setPeople]=useState([]),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [section,setSection]=useState('basic');
  const [ocrScale,setOcrScale]=useState(1);
  const reading = regionReadings?.find(r=>r.scale===ocrScale) || regionReadings?.[0];
  const ocrText = reading?.lines.map(line=>line.text).join('');
  const [showFamily,setShowFamily]=useState(true);
  useEffect(()=>{
    onFamilyOverlayChange?.(section==='relations' && showFamily);
    return ()=>onFamilyOverlayChange?.(false);
  },[section,showFamily,onFamilyOverlayChange]);
  const [busy,setBusy]=useState(false),[reason,setReason]=useState(''),[ready,setReady]=useState(false);
  async function request(url,options) {
    const response=await fetch(url,options),result=await response.json();
    if(!response.ok) throw Error(response.status===401 ? '로그인이 필요합니다. 입력값을 복사해 두고 다시 로그인하세요.' : result.error);
    return result;
  }
  async function load(id) {
    setBusy(true);setError('');setNotice('');
    try {setData(await request('/api/editor?id='+id));setReason('');}
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function search(q='') {try{setPeople((await request('/api/editor?q='+encodeURIComponent(q))).people);setReady(true);}catch(e){setError(e.message);}}
  useEffect(()=>{if(embedded){setReady(true);if(personId)load(personId);}else{search();const id=new URLSearchParams(location.search).get('id');if(id)load(id);}},[personId,embedded]);
  async function submit(body) {
    setBusy(true);setError('');setNotice('');
    try {
      const result=await request('/api/editor',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,...(body.action==='createFact'?{occurrenceId}:{}),personId:data?.person.id,version:data?.version,reason})});
      setData(result);setNotice('저장했습니다. 현재 DB 값과 변경 이력을 갱신했습니다.');if(!embedded)await search();await onSaved?.(result);
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <div className={embedded ? 'editor-panel' : 'editor-page'}>
    {embedded ? <button onClick={onClose} disabled={busy}>편집 닫기 · 현재 검수값</button> : <><a href="/">← 스캔 검수</a> · <a href={`/login?returnTo=${encodeURIComponent(data?.person.id ? '/edit?id='+data.person.id : '/edit')}`}>로그인 / 계정</a></>}
    <h2>인물·부가 정보 편집</h2>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    {ready && <fieldset disabled={busy}>
      {!embedded && <><form onSubmit={e=>{e.preventDefault();search(new FormData(e.currentTarget).get('q'));}}><label>인물 한자 이름 또는 번호<input name="q"/></label><button>찾기</button></form>
      <p>최대 100명 표시 · 삭제한 인물도 포함됩니다.</p>
      <select aria-label="편집할 인물" value={data?.person.id||''} onChange={e=>{if(e.target.value)load(e.target.value);}}><option value="">인물 선택</option>{people.map(p=><option key={p.id} value={p.id}>#{p.id} {p.name_hanja||'이름 미상'} · {p.review_status}</option>)}</select></>}
      {data && <button onClick={()=>load(data.person.id)}>저장값 다시 불러오기 (입력 초기화)</button>}
      <label>변경 메모 (선택)<input placeholder="예: 스캔 대조 후 독음 확정" value={reason} onChange={e=>setReason(e.target.value)} maxLength={2000}/></label>
      {!embedded && <details><summary>독립 인물 추가</summary><p>등록 후 스캔의 이름을 선택하고 ‘스캔 영역·인물 연결 편집’에서 이 인물에 연결하세요.</p><form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget),unknown=f.get('unknown')==='on';submit({action:'createPerson',patch:{name_hanja:unknown?null:f.get('name').trim(),name_unknown:unknown}});}}>
        <label>한자 이름<input name="name"/></label><label><input type="checkbox" name="unknown"/>이름 미상</label><button>인물 추가</button></form></details>}
      {data && <div key={data.version}>
        <h3>{data.person.name_hanja||'이름 미상'} (#{data.person.id}) · {data.readings.find(r=>r.status==='confirmed'&&r.name_hanja_snapshot===data.person.name_hanja)?.reading||'확정 독음 없음'}</h3>
        {reading && <label>이 인물에 사용할 영역 OCR 판독문
          <select value={reading.scale} onChange={event=>setOcrScale(Number(event.target.value))}>
            {regionReadings.map(r=><option key={r.scale} value={r.scale}>{r.scale}배 · {r.lines.map(line=>line.text).join(' / ')}</option>)}
          </select>
        </label>}
        <nav className="detail-tabs" aria-label="편집 항목">{[['basic','이름·독음'],['facts','부가 정보'],['relations','관계'],['history','변경 이력']].map(([id,label])=><button type="button" key={id} aria-pressed={section===id} onClick={()=>setSection(id)}>{label}</button>)}</nav>
        {section==='relations' && <>
          {embedded && <label><input type="checkbox" checked={showFamily} onChange={event=>setShowFamily(event.target.checked)}/>
            스캔에 부모·자녀 후보 표시 (이 쪽 OCR 후보 {familyCandidateCount}명 · 보라색)</label>}
          <RelationEditor data={data} submit={submit}/>
        </>}
        {data.exclusions.length>0 && <p>기존 제외 기록이 있습니다. 상태를 확정해도 제외 기록은 유지됩니다.</p>}
        <section hidden={section!=='basic'}><form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget),unknown=f.get('unknown')==='on';submit({action:'savePerson',patch:{name_hanja:unknown?null:f.get('name').trim(),name_unknown:unknown,review_status:f.get('status')}});}}>
          <label>한자 이름<input name="name" defaultValue={data.person.name_hanja||''}/></label><label><input name="unknown" type="checkbox" defaultChecked={data.person.name_unknown}/>이름 미상</label>
          <InsertReading text={ocrText} field="name" marker={marker}>한자 이름에 판독문 넣기</InsertReading>
          <label>검수 상태<select name="status" defaultValue={data.person.review_status}>{choices.status.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
          <button>인물 저장</button><button type="button" onClick={()=>submit({action:'savePerson',patch:{review_status:'rejected'}})}>인물 삭제 (거절)</button>
        </form>
        <form onSubmit={e=>{e.preventDefault();submit({action:'saveReading',reading:new FormData(e.currentTarget).get('reading')});}}>
          <label>확정 독음 (비우면 확정 해제)<input name="reading" maxLength={100} defaultValue={data.readings.find(r=>r.status==='confirmed'&&r.name_hanja_snapshot===data.person.name_hanja)?.reading||''}/></label><button>독음 저장</button>
          <p>독음 후보: {data.readings.filter(r=>r.status==='candidate'&&r.name_hanja_snapshot===data.person.name_hanja).map(r=>r.reading).join(', ')||'없음'}</p>
        </form>
        </section><section hidden={section!=='facts'}><h3>부가 정보</h3><p>기존 원문은 보존합니다. 판독 정정은 수동 풀이에 기록하세요. 혼인 상대와 부모·자녀 연결은 관계 탭에서 편집합니다.</p>
        <p>날짜 입력은 출생·사망·매장 날짜 등에서만 엽니다. 일반 원문 속 날짜를 따로 구조화하려면 해당 항목의 종류를 먼저 바꿔 주세요.</p>
        {data.facts.map(f=><details key={f.id}><summary>#{f.id} {kindLabel[f.kind]||f.kind} · {f.raw_text} · {choices.status.find(([value])=>value===f.review_status)?.[1]}</summary><FactForm ocrText={ocrText} fact={f} submit={submit} busy={busy} person={data.person} related={data.related} marriage={data.relations.marriages.find(m=>m.fact_ids.includes(f.id))}/></details>)}
        <details><summary>부가 정보 추가</summary><FactForm ocrText={ocrText} submit={submit} busy={busy} person={data.person} related={data.related}/></details>
        </section><section hidden={section!=='history'}><h3>최근 변경 이력 (최대 50건)</h3>{data.history.map(h=><details key={h.id}><summary>{h.changed_at} · {h.table_name} #{h.record_id} · {h.operation} · {h.reason}</summary><p>작업자: {h.actor}</p><pre>{JSON.stringify({before:h.before_value,after:h.after_value},null,2)}</pre></details>)}
        </section>
      </div>}
    </fieldset>}
  </div>;
}
