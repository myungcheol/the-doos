import {problem} from './person-editor.mjs';

const validId = value => typeof value==='string' && /^[1-9][0-9]{0,18}$/.test(value);

export async function saveOccurrence(pool, {occurrenceId, importId, version, box, personId}, actor) {
  if (![occurrenceId,importId].every(validId) || (personId!==null && !validId(personId)) ||
      typeof version!=='string' || !Array.isArray(box) || box.length!==4 || !box.every(Number.isFinite))
    throw problem('출현 번호와 영역 좌표를 확인하세요.');
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock(230023)');
    const {rows:[row]} = await db.query(`SELECT o.person_id,o.xmin::text AS version,im.width,im.height
      FROM genealogy.person_occurrences o JOIN genealogy.page_images im ON im.id=o.original_image_id
      JOIN genealogy.import_occurrences m ON m.occurrence_id=o.id
      WHERE o.id=$1 AND m.import_id=$2 FOR UPDATE OF o`,[occurrenceId,importId]);
    if (!row) throw problem('이 실행에 연결된 스캔 위치가 없습니다.',404);
    if (row.version!==version) throw problem('다른 변경이 있습니다. 쪽을 다시 조회한 뒤 수정하세요.',409);
    const [left,top,right,bottom] = box;
    if (left<0 || top<0 || right>row.width || bottom>row.height || left>=right || top>=bottom)
      throw problem('영역은 원본 이미지 안에 있어야 하며 너비와 높이가 0보다 커야 합니다.');
    if (personId!==row.person_id) {
      if (!personId || !(await db.query('SELECT FROM genealogy.current_persons WHERE id=$1',[personId])).rowCount)
        throw problem('연결할 인물을 다시 선택하세요.');
    }
    await db.query("SELECT set_config('genealogy.actor',$1,true),set_config('genealogy.reason','스캔 영역·인물 연결 편집',true)",[actor]);
    await db.query(`UPDATE genealogy.person_occurrences SET person_id=$2,left_px=$3,top_px=$4,right_px=$5,bottom_px=$6
      WHERE id=$1`,[occurrenceId,personId,...box]);
    await db.query('COMMIT');
    return {occurrenceId};
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {db.release();}
}
