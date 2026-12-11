# PostgreSQL → MySQL 전환 대응표 (T047)

## 확정 범위

- 기준 DB: MySQL 8.4 LTS, InnoDB, `utf8mb4`.
- 새 설치: 기존 데이터는 이전하지 않는다. PostgreSQL 볼륨은 별도 작업으로 지우지 않으며 MySQL은 새 볼륨을 쓴다.
- 논리 스키마: MySQL DB 하나(`genealogy`)에 기존 `genealogy` 테이블과 인증 테이블을 함께 둔다. MySQL의 database/schema 모델에 맞춰 SQL에서 `genealogy.`·`identity.` 접두어를 제거한다. 기존 테이블 이름은 유지해 변환과 충돌을 줄인다.
- 사용자 행 ID: `BIGINT AUTO_INCREMENT`; Node 연결은 큰 정수를 문자열로 읽는다. 식별자 생성과 반환은 DB `RETURNING` 대신 insert result의 `insertId`를 사용한다.
- 문자셋·정렬: `utf8mb4`와 명시적 collation을 설정한다. Unicode NFKC 정규화는 DB collation에 기대지 않고 앱에서 만든 정규화 이름 열에 저장해 검색한다.

## 기능별 대응

| 현재 PostgreSQL 기능 | 프로젝트에서 쓰는 곳 | MySQL 전환 설계 | 후속 티켓 |
|---|---|---|---|
| `bigint GENERATED ... AS IDENTITY`, `RETURNING` | 모든 주요 ID, Python `insert`, Node 쓰기 쿼리 | `BIGINT AUTO_INCREMENT`; `insertId`를 쓰고 추가 열이 필요하면 PK로 재조회 | T049, T050~T052 |
| PostgreSQL `text`, `boolean`, `timestamptz`, `double precision` | 페이지/OCR/인물 데이터 | `VARCHAR` 또는 `LONGTEXT`, `BOOLEAN`(TINYINT), UTC 기준 `DATETIME(3)`, `DOUBLE` | T049 |
| `jsonb` 및 jsonb 연산·집계 | OCR 원문·설정·다각형·사실 근거·감사 스냅샷, API 응답 조립 | MySQL `JSON`; JSON 추출·집계 SQL은 MySQL JSON 함수로 바꾸고 복잡한 응답 조립은 Node/Python에서 수행 | T049~T052 |
| PostgreSQL 배열 (`double precision[]`, `integer[]`) | affine 좌표 행렬, OCR 상자 | 고정 길이 수치 배열은 JSON으로 저장하고 경계·길이를 앱에서 검증. 검색·조인 키로 쓰지 않음 | T049, T050~T051 |
| CHECK 제약 및 trigger 함수 | 좌표·날짜·출현/근거 같은 쪽 검사, 원본 불변성, 감사 이력, 검수 잠금 | 지원되는 단순 CHECK/FK/UNIQUE는 유지. 행 교차 검사, 감사 actor/reason 전달, 승인 편집 보호는 트랜잭션 서비스 로직으로 이동. 원본 불변성처럼 단순한 규칙은 필요하면 MySQL trigger로 유지 | T049, T052 |
| 부분 유일 인덱스 | 페이지별 원본 이미지 하나, 확정 독음 하나, 적용 import 하나, 관리자 하나 | nullable generated column에 조건부 키를 계산하고 그 열에 UNIQUE 적용. 동시 생성은 트랜잭션과 중복 키 처리를 함께 사용 | T049, T050, T052 |
| `ON CONFLICT`, `ON CONFLICT ... DO UPDATE` | 출처·혼인·재판독 결과의 중복 방지 | 필요한 고유 키별 `INSERT IGNORE` 또는 `ON DUPLICATE KEY UPDATE`로 바꾼다. 무관한 제약 위반까지 숨기지 않도록 대상별 처리를 분리 | T050~T052 |
| 트랜잭션 로컬 설정 `set_config` | 이력의 actor/reason과 편집 보호 | 애플리케이션이 명시적 트랜잭션에서 변경 후 이력 행을 같은 트랜잭션에 기록. DB 세션 변수를 요청 간 전달하지 않음 | T052 |
| JSON 기반 동적 patch 저장 함수·current views | `review_values`, 제외·검수 상태와 current_* view | 허용 필드 목록을 앱에서 검증하고, 명시적 트랜잭션에서 현재 행 잠금→수정→감사 기록. current_* 및 label 뷰는 필요한 SQL view 또는 조회 모듈로 재작성 | T049, T051~T052 |
| `pg_advisory_*_lock`, `xmin` 낙관적 버전 | OCR 페이지 중복 방지·배치 단독 실행·계보/편집 잠금·출현 버전 | 작업 키를 기록하는 DB lock 행을 `SELECT ... FOR UPDATE`로 잠그거나 MySQL named lock을 사용. 행 버전은 명시적 정수 `version`으로 관리 | T050~T052 |
| PL/pgSQL 재귀 함수·cycle trigger·`WITH RECURSIVE` | 부모/자녀 한 단계, 검수 시 순환 차단, 트리 탐색 | 탐색은 MySQL 8.4 recursive CTE. 엣지 변경은 트랜잭션에서 단일 lineage lock 행을 잠근 뒤 재귀 CTE로 cycle 확인하고 저장 | T049, T053 |
| `pg_trgm`, `normalize(..., NFKC)`, regexp/substr | 유사 이름 검색, 배우자 본관 표시 | 앱에서 NFKC 값 저장 및 prefix/substring용 검색 전략을 마련. 정규화 이름 인덱스와 `LIKE`를 기본으로 하고 trigram 수준 부분일치가 꼭 필요하면 별도 검색 인덱스/라이브러리를 비교 | T049, T053 |
| `LATERAL`, `FILTER`, `NULLS LAST`, `IS DISTINCT FROM`, `ANY(array)` | 인물/계보 조합 조회와 결과 순서 | derived table/window functions 또는 애플리케이션 조합, 명시적 NULL 정렬 키, null-safe 비교 `<=>`, 파라미터별 `IN (?,...)`로 변환 | T051~T053 |
| `pg` 결과 계약 (`{rows,rowCount}`), `$n`, `::type` | 웹 전체 DB 접근 | `mysql2/promise` 공통 래퍼가 `{rows,rowCount,insertId}`를 제공하고 `?` placeholder를 쓴다. `rowCount`는 matched-row 의미로 설정해 인증 라이브러리와 일치 | T051~T052 |
| psycopg 커넥션·`Jsonb`·`sql.Identifier` | 페이지 적재기·배치·보고서·스키마 검증 | Python MySQL 드라이버를 정하고 JSON 직렬화, 동적 identifier allowlist, context-managed transaction을 적용 | T050 |
| PostgreSQL namespace `genealogy` / `identity` | DB 객체 분리와 Better Auth의 `search_path` | 단일 `genealogy` database에 인증 테이블도 둔다. Better Auth의 내장 MySQL 연결(Kysely/mysql2)을 사용하고 필요한 테이블을 같은 database에 생성 | T049, T052 |

## 마이그레이션·초기화 방식

1. 기존 `db/migrations/*.up.sql`은 PostgreSQL 전용 기록으로 보존하고 MySQL 전용 신규 migration 디렉터리를 만든다.
2. MySQL migration은 새 `schema_migrations` 테이블에 순서·설명·시각을 기록한다. MySQL DDL은 암묵적 commit이 있으므로 파일 전체를 PostgreSQL처럼 단일 트랜잭션 롤백할 수 있다고 가정하지 않는다.
3. 초기 설치는 빈 MySQL database에 migration을 순서대로 적용한다. 중간 실패 시 migration이 남긴 객체/기록을 확인하고, 아직 사용자 데이터가 없는 로컬 초기 DB라면 database를 재생성해 처음부터 적용한다.
4. 앱 시작 시 자동으로 destructive 초기화하지 않는다. 현재 개발 DB인지 확인하고 초기화는 별도 명시 명령으로 한다.
5. 이 티켓에서는 변환·실행 코드를 바꾸지 않는다. 스키마 구현은 T049, 실제 연결·쿼리 포팅은 T050~T053, 오래된 PostgreSQL 경로 정리는 T054다.

## 의존 지점 목록

- PostgreSQL 스키마·함수·트리거·인덱스: `db/migrations/001`~`017` (개념 스키마 전체).
- Python: `scripts/import_page.py`, `scripts/ocr_batch.py`, `scripts/ocr_report.py`, `scripts/verify_db_schema.py`와 `requirements-db.txt`.
- Node: `review-web/lib/review-db.js`, `auth.js`, `admin-account.mjs`, `book-*.mjs`, `name-search.mjs`, `person-editor.mjs`, `relation-editor.mjs`, `occurrence-editor.mjs`, `review-records.mjs`, 모든 `/app/api` 쿼리.
- 운영·실행 문서: `compose.yaml`, `.env.postgres.example`, `README.md`, `db/README.md`, `db/import-page.md`, `docs/research/local-postgres.md`, `docs/research/admin-auth.md` 및 검증 스크립트.

## 참고

- MySQL 8.4 LTS: [릴리스 안내](https://dev.mysql.com/doc/refman/8.4/en/mysql-releases.html).
- Better Auth는 mysql2 연결을 통한 MySQL을 지원한다. timezone을 `Z`로 고정하고 기본 `FOUND_ROWS` 플래그를 유지한다: [MySQL adapter](https://better-auth.com/docs/adapters/mysql).
- 모든 대응 항목은 기능을 보존할 설계안이며 MySQL DDL·쿼리의 정확한 형태와 동시성 동작은 해당 구현 티켓에서 검증한다.
