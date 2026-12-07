import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {reviewDB} from '../../../../lib/review-db';
import path from 'node:path';
import {promisify} from 'node:util';
import {getAuth, authReady} from '../../../../lib/auth';
import {authorize} from '../../../../lib/authorization.mjs';

const run = promisify(execFile);
let running = false;
const fail = (error, status) => Response.json({error}, {status});

const columns = 'id, page_key, import_id, occurrence_id, person_id, corrected_hash, box, readings, created_at';

export async function GET(request, {params}) {
  if (!authReady()) return fail('로그인 설정이 필요합니다.', 503);
  const auth = await authorize(getAuth(), request, {admin:true});
  if (auth.response) return auth.response;
  const {page} = await params;
  if (!/^\d{3}$/.test(page)) return fail('잘못된 쪽 번호입니다.',400);
  try {
    const result = await reviewDB().query(`SELECT ${columns} FROM genealogy.region_ocr_results WHERE page_key=$1 ORDER BY id DESC`,[page]);
    return Response.json(result.rows,{headers:{'Cache-Control':'no-store'}});
  } catch {
    return fail('저장된 영역 OCR을 불러올 수 없습니다. DB 연결과 마이그레이션 016을 확인하세요.',503);
  }
}

export async function POST(request, {params}) {
  if (!authReady()) return fail('로그인 설정이 필요합니다.', 503);
  const auth = await authorize(getAuth(), request, {admin:true, mutation:true});
  if (auth.response) return auth.response;

  const {page} = await params;
  const body = await request.json().catch(() => null);
  const box = body?.box;
  if (!/^\d{3}$/.test(page) || !Array.isArray(box) || box.length !== 4 ||
      !box.every(Number.isSafeInteger) || box[0]<0 || box[1]<0 || box[0]>=box[2] || box[1]>=box[3]) {
    return fail('스캔에서 판독할 영역을 다시 선택하세요.', 400);
  }
  const {importId=null, occurrenceId=null, personId=null} = body;
  if ([importId,occurrenceId,personId].some(id=>id!==null && (typeof id!=='string' || !/^[1-9]\d{0,17}$/.test(id))) ||
      (personId && !occurrenceId) || (occurrenceId && !importId) || (body.corrected && !importId)) return fail('잘못된 판독 대상입니다.',400);
  const root = path.resolve(process.cwd(), '..');
  let image = path.join(root, 'scan/genealogy', page+'.jpg');
  if (body.corrected !== null) {
    if (typeof body.corrected !== 'string' || !/^[a-f0-9]{64}$/.test(body.corrected)) return fail('잘못된 보정본입니다.', 400);
    image = path.join(root, 'data/ocr/deskew', page+'-'+body.corrected+'.png');
  }
  if (running) return fail('다른 영역을 판독하고 있습니다. 잠시 후 다시 실행하세요.', 429);
  running = true;
  try {
    const {stdout} = await run(path.join(root,'.venv/bin/python'), [
      path.join(root,'scripts/ocr_region.py'), image, ...box.map(String),
    ], {timeout:120000, signal:request.signal, env:{...process.env, DISABLE_MODEL_SOURCE_CHECK:'True'}});
    const readings = JSON.parse(stdout.trimEnd().split('\n').at(-1));
    const values = [page, importId, occurrenceId, personId, body.corrected, box, JSON.stringify(readings)];
    const fingerprint = createHash('sha256').update(JSON.stringify(values)).digest('hex');
    const db = reviewDB();
    const saved = await db.query(`INSERT INTO genealogy.region_ocr_results
      (page_key,import_id,occurrence_id,person_id,corrected_hash,box,readings,fingerprint,actor)
      SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9
      WHERE $2::bigint IS NULL OR EXISTS (
        SELECT FROM genealogy.page_imports i JOIN genealogy.pages p ON p.id=i.page_id
        JOIN genealogy.ocr_runs r ON r.id=i.run_id JOIN genealogy.page_images im ON im.id=r.image_id
        WHERE i.id=$2 AND p.section='genealogy' AND p.page_key=$1
          AND ($5::text IS NULL OR (im.variant='deskewed' AND im.sha256=$5))
          AND ($3::bigint IS NULL OR EXISTS (
            SELECT FROM genealogy.import_occurrences m JOIN genealogy.person_occurrences o ON o.id=m.occurrence_id
            WHERE m.import_id=i.id AND o.id=$3 AND o.person_id IS NOT DISTINCT FROM $4::bigint)))
      ON CONFLICT (fingerprint) DO UPDATE SET fingerprint=EXCLUDED.fingerprint
      RETURNING ${columns}`, [...values, fingerprint, auth.user.id]);
    if (!saved.rowCount) return fail('쪽 또는 연결된 인물이 변경되었습니다. 다시 조회하세요.',409);
    return Response.json(saved.rows[0]);
  } catch (error) {
    if (error.code === 2) return fail('선택 영역이 스캔 범위를 벗어났습니다.', 400);
    if (error.code === 3) return fail('스캔 파일을 읽을 수 없습니다.', 404);
    if (error.severity || error.code === 'ECONNREFUSED') return fail('판독 결과를 저장하지 못했습니다. DB 연결과 마이그레이션 016을 확인하세요.',503);
    console.error('영역 OCR 실패', error.stderr?.slice(-1500) || error.code);
    return fail('영역 판독에 실패했습니다. OCR 실행 환경과 이미지 파일을 확인하세요.', 500);
  } finally {
    running = false;
  }
}
