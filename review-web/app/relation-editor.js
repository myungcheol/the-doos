'use client';
import {useState} from 'react';

const types = {
  marriages:{spouse:'배우자',concubine:'첩'},
  lineage:{unspecified:'구분 미상',birth:'친생',adoptive:'입양'},
};
const statuses = {pending:'미검수',confirmed:'확정',rejected:'거절'};

function personLabel(id, name) {
  return (name || '이름 미상')+' (#'+id+')';
}

function RelationForm({group,edge,person,submit}) {
  const marriage=group==='marriages';
  const startsHere=!edge || edge.first_id===person.id;
  const [position,setPosition]=useState(startsHere?'first':'second');
  const [other,setOther]=useState(edge ? {
    id:startsHere?edge.second_id:edge.first_id,
    name_hanja:startsHere?edge.second_name:edge.first_name,
  } : null);
  const [query,setQuery]=useState(''),[results,setResults]=useState([]),[message,setMessage]=useState('');
  async function search() {
    try {
      const response=await fetch('/api/editor?q='+encodeURIComponent(query.trim()));
      const result=await response.json();
      if(!response.ok) throw Error(result.error);
      const matches=result.people.filter(row=>row.id!==person.id && row.review_status!=='rejected');
      setResults(matches);
      setMessage(matches.length?'':'찾은 인물이 없습니다.');
    } catch(error) {setResults([]);setMessage(error.message);}
  }
  function save(event) {
    event.preventDefault();
    if(!other) {setMessage('연결할 인물을 선택하세요.');return;}
    const form=new FormData(event.currentTarget);
    submit({action:'saveRelation',patch:{
      group,edgeId:edge?.id,first:position==='first'?person.id:other.id,
      second:position==='first'?other.id:person.id,type:form.get('type'),
      status:form.get('status'),traverse:form.has('traverse'),
    }});
  }
  return <section>
    <p>상대 인물: {other?personLabel(other.id,other.name_hanja):'미선택'}</p>
    <details open={!edge || undefined}><summary>상대 인물 선택</summary>
      <form onSubmit={e=>{e.preventDefault();search();}}>
        <label>한자 이름 또는 인물 번호<input value={query} onChange={e=>setQuery(e.target.value)} required/></label>
        <button>검색</button>
      </form>
      {message && <p role="status">{message}</p>}
      {results.map(row=><button type="button" key={row.id} aria-pressed={other?.id===row.id} onClick={()=>setOther(row)}>{personLabel(row.id,row.name_hanja)}</button>)}
    </details>
    <form onSubmit={save}>
      <label>선택 인물 {personLabel(person.id,person.name_hanja)}의 위치
        <select value={position} onChange={e=>setPosition(e.target.value)} disabled={marriage && !!edge}>
          <option value="first">{marriage?'배우자가 기록된 인물':'부모'}</option>
          <option value="second">{marriage?'배우자·첩으로 기록된 인물':'자녀'}</option>
        </select>
      </label>
      <label>관계 종류<select name="type" defaultValue={edge?.relation_type}>
        {Object.entries(types[group]).map(([value,label])=><option key={value} value={value}>{label}</option>)}
      </select></label>
      <label>검수 상태<select name="status" defaultValue={edge?.review_status||'confirmed'}>
        {Object.entries(statuses).map(([value,label])=><option key={value} value={value}>{label}</option>)}
      </select></label>
      {!marriage && <label><input type="checkbox" name="traverse" defaultChecked={edge?.in_lineage??true}/> 선조·후손 탐색에 포함</label>}
      {edge?.sources?.length>0 && <p>이 혼인의 검수 상태는 부가 정보에 있는 배우자 원문 {edge.sources.length}건에도 적용됩니다.</p>}
      {edge?.sources?.map((source,i)=><p key={i}>원문 근거: {source}</p>)}
      {edge?.parent_occurrence_id && <p>근거 출현: 부모 #{edge.parent_occurrence_id} · 자녀 #{edge.child_occurrence_id}</p>}
      {edge?.evidence?.note && <p>등록 메모: {edge.evidence.note}</p>}
      <button disabled={!other}>관계 저장</button>
      {edge && edge.review_status!=='rejected' && <button type="button" onClick={()=>submit({action:'saveRelation',patch:{
        group,edgeId:edge.id,first:edge.first_id,second:edge.second_id,type:edge.relation_type,
        status:'rejected',traverse:edge.in_lineage,
      }})}>기존 관계 삭제 (거절)</button>}
    </form>
  </section>;
}

export default function RelationEditor({data,submit}) {
  return <>{Object.entries(data.relations).map(([group,edges])=><section key={group}>
    <h3>{group==='marriages'?'혼인':'부모·자녀'}</h3>
    {edges.map(edge=><details key={edge.id}><summary>
      {personLabel(edge.first_id,edge.first_name)} {group==='marriages'?'↔':'→'} {personLabel(edge.second_id,edge.second_name)}
      {' · '}{types[group][edge.relation_type]} · {statuses[edge.review_status]}
      {edge.sources?.length>0 && (!edge.first_name || !edge.second_name) && <> · 원문 {edge.sources[0]}</>}
    </summary><RelationForm group={group} edge={edge} person={data.person} submit={submit}/></details>)}
    <details><summary>{group==='marriages'?'혼인':'부모·자녀'} 관계 추가</summary>
      <RelationForm group={group} person={data.person} submit={submit}/>
    </details>
  </section>)}</>;
}
