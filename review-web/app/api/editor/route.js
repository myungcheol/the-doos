import {getAuth,authReady} from '../../../lib/auth';
import {authorize} from '../../../lib/authorization.mjs';
import {reviewDB} from '../../../lib/review-db';
import {saveOccurrence} from '../../../lib/occurrence-editor.mjs';
import {editPerson,personSnapshot} from '../../../lib/person-editor.mjs';

async function handle(request) {
  if(!authReady()) return Response.json({error:'로그인 설정이 필요합니다.'},{status:503});
  try {
    const result=await authorize(getAuth(),request,{admin:true,mutation:request.method==='POST'});
    if(result.response) return result.response;
    const db=reviewDB();
    let data;
    if(request.method==='POST') {
      const text=await request.text();
      if(text.length>50000) return Response.json({error:'요청이 너무 큽니다.'},{status:413});
      let body;try {body=JSON.parse(text);} catch {return Response.json({error:'잘못된 요청입니다.'},{status:400});}
      data=body?.action==='saveOccurrence' ? await saveOccurrence(db,body,result.user.id) : await editPerson(db,body,result.user.id);
    } else {
      const query=new URL(request.url).searchParams;
      if(query.has('id')) {
        if(!/^\d{1,19}$/.test(query.get('id'))) return Response.json({error:'잘못된 인물 번호입니다.'},{status:400});
        data=await personSnapshot(db,query.get('id'));
      } else {
        const search=(query.get('q')||'').slice(0,100);
        const {rows}=await db.query(`SELECT p.id,l.label AS name_hanja,p.name_unknown,p.review_status FROM genealogy.persons p JOIN genealogy.person_labels l ON l.id=p.id
          WHERE strpos(COALESCE(l.label,''),$1)>0 OR p.id::text=$1 OR $1='' ORDER BY p.id DESC LIMIT 100`,[search]);
        data={people:rows};
      }
    }
    return Response.json(data,{headers:{'Cache-Control':'no-store'}});
  } catch(error) {
    const status=error.status || (/^(22|23)/.test(error.code||'') ? 400 : 500);
    return Response.json({error:error.status ? error.message : status===400 ? '이름·날짜·필수값의 형식이나 범위를 확인하세요.' : '저장 또는 조회에 실패했습니다.'},{status});
  }
}
export {handle as GET,handle as POST};
