export async function readRelations(db, id) {
  const {rows:marriages} = await db.query(`SELECT m.id,m.person_id AS first_id,m.spouse_id AS second_id,
      a.label AS first_name,b.label AS second_name,m.relation_type,m.review_status,
      ARRAY(SELECT s.fact_id::text FROM genealogy.marriage_sources s WHERE s.marriage_id=m.id ORDER BY s.id) AS fact_ids,
      ARRAY(SELECT f.raw_text FROM genealogy.marriage_sources s JOIN genealogy.person_facts f ON f.id=s.fact_id
        WHERE s.marriage_id=m.id ORDER BY s.id) AS sources
    FROM genealogy.marriages m JOIN genealogy.person_labels a ON a.id=m.person_id
    JOIN genealogy.person_labels b ON b.id=m.spouse_id WHERE $1 IN (m.person_id,m.spouse_id) ORDER BY m.id`,[id]);
  const {rows:lineage} = await db.query(`SELECT e.id,e.parent_id AS first_id,e.child_id AS second_id,
      a.label AS first_name,b.label AS second_name,e.relation_type,e.review_status,
      e.in_lineage,e.parent_occurrence_id,e.child_occurrence_id,e.method,e.evidence
    FROM genealogy.parent_child e JOIN genealogy.person_labels a ON a.id=e.parent_id
    JOIN genealogy.person_labels b ON b.id=e.child_id WHERE $1 IN (e.parent_id,e.child_id) ORDER BY e.id`,[id]);
  return {marriages,lineage};
}

function invalid(message,status=400) {throw Object.assign(new Error(message),{status});}

// Both editor entry points record one decision about this marriage and its descriptions.
export async function reviewMarriage(db, id, type, status, actor, reason) {
  await db.query('SELECT genealogy.review_marriage($1,$2,$3,$4,$5)',[id,type,status,actor,reason]);
  await db.query(`SELECT genealogy.review_values('fact',f.id,jsonb_build_object('review_status',$2::text),$3,$4)
    FROM genealogy.marriage_sources s JOIN genealogy.person_facts f ON f.id=s.fact_id
    WHERE s.marriage_id=$1 AND f.review_status<>$2`,[id,status,actor,reason]);
}

export async function saveRelation(db, snapshot, patch, actor, reason) {
  if (!patch || !['marriages','lineage'].includes(patch.group)) invalid('관계 종류를 선택하세요.');
  const marriage = patch.group==='marriages';
  const id = snapshot.person.id;
  const old = patch.edgeId && snapshot.relations[patch.group].find(edge=>edge.id===patch.edgeId);
  if (patch.edgeId && !old) invalid('선택한 인물의 관계가 아닙니다.',404);
  const {first,second,type,status,traverse} = patch;
  if (![first,second].every(value=>typeof value==='string' && /^\d{1,19}$/.test(value)) ||
      ![first,second].includes(id) || first===second) invalid('서로 다른 두 인물을 선택하세요.');
  if (!(marriage ? ['spouse','concubine'] : ['unspecified','birth','adoptive']).includes(type) ||
      !['pending','confirmed','rejected'].includes(status) || (!marriage && typeof traverse!=='boolean')) {
    invalid('관계의 종류와 검수 상태를 확인하세요.');
  }
  const replacement = old && (old.first_id!==first || old.second_id!==second);
  if (replacement && status==='rejected') invalid('상대 변경과 거절은 각각 저장하세요.');
  if (marriage && replacement && old.first_id===second && old.second_id===first) invalid('같은 혼인의 양끝은 바꿀 수 없습니다.');
  try {
    if (replacement) {
      if (marriage) await reviewMarriage(db,old.id,old.relation_type,'rejected',actor,reason);
      else await db.query("UPDATE genealogy.parent_child SET review_status='rejected',review_locked=true WHERE id=$1",[old.id]);
    }
    if (old && !replacement) {
      if (marriage) await reviewMarriage(db,old.id,type,status,actor,reason);
      else await db.query('UPDATE genealogy.parent_child SET relation_type=$2,review_status=$3,in_lineage=$4,review_locked=true WHERE id=$1',[old.id,type,status,traverse]);
    } else if (marriage) {
      await db.query('INSERT INTO genealogy.marriages(person_id,spouse_id,relation_type,review_status,review_locked) VALUES ($1,$2,$3,$4,true)',[first,second,type,status]);
    } else {
      await db.query(`INSERT INTO genealogy.parent_child(parent_id,child_id,relation_type,review_status,in_lineage,method,evidence,review_locked)
        VALUES ($1,$2,$3,$4,$5,'manual',$6,true)`,[first,second,type,status,traverse,{note:reason}]);
    }
  } catch(error) {
    if (error.code==='23505') invalid('같은 관계가 이미 있습니다. 목록에서 기존 관계를 선택해 수정하세요.',409);
    if (error.message==='parent-child cycle') invalid('자기 선조가 되는 연결은 저장할 수 없습니다.');
    if (error.code==='23503') invalid('선택한 인물을 찾을 수 없습니다.',404);
    throw error;
  }
}
