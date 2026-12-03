# 관리자 로그인 (T021)

소셜 로그인은 보류한다. 외부 개발자 앱 등록 없이 관리자 한 명의 이메일·비밀번호로 로그인한다. 웹 회원가입은 없고 공개 열람은 로그인 없이 유지한다. 이메일은 로그인 식별자이며 인증 메일 발송 기능은 없다.

## 설정

로컬 PostgreSQL에 001~009가 적용된 상태에서 저장소 루트에서 실행한다. 이미 010이 적용되어 있으면 반복하지 않는다.

```bash
docker compose exec -T postgres sh -c 'psql -X -v ON_ERROR_STOP=1 --single-transaction -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < db/migrations/010_auth.up.sql
cd review-web
npm install
```

`.env.example`을 참고해 `review-web/.env.local`에 `BETTER_AUTH_URL=http://localhost:3000`과 `BETTER_AUTH_SECRET`을 설정한다. Secret은 `openssl rand -hex 32`로 생성한다. 이 파일은 Git에서 제외된다. 기존 파일이 있으면 덮어쓰지 않는다. 배포 시 URL은 실제 HTTPS 주소로 바꾼다.

```bash
node scripts/set-admin.mjs admin@example.com
npm run dev
```

이메일은 본인이 쓸 값으로 바꾼다. 명령이 비밀번호를 두 번 묻는다(12~128자, 입력은 화면에 표시되지 않음). 비밀번호를 명령 인자·환경변수·채팅에 넣지 않는다. Python 3의 getpass를 이용하므로 터미널에서 실행한다. DB 연결은 기존 `.env` 또는 PG 환경변수를 사용한다.

같은 이메일로 다시 실행하면 비밀번호를 재설정하며 기존 세션을 모두 폐기한다. 다른 관리자 계정이 이미 있으면 새 관리자 생성을 거부한다. 관리자 교체·일반 사용자 발급은 이번 범위에 포함하지 않는다.

## 사용자 검수

1. 로그아웃 상태에서도 `/`에서 기존 스캔과 OCR 결과를 볼 수 있다.
2. 쪽과 인물을 선택한 뒤 관리자 로그인을 누르면 로그인 후 같은 쪽·OCR 실행·인물·탭으로 돌아온다. 관리자에게는 ‘전체 인물 검색·추가’와 ‘현재 검수값’의 ‘선택한 인물 편집’이 표시된다. 로그인 주소를 직접 열어 로그인하면 001쪽으로 간다.
3. 로그인 상태로 `/api/admin/status`를 열면 자기 ID와 admin이 나온다.
4. 로그아웃 후 같은 API를 열면 401이다. 틀린 비밀번호로 로그인되지 않는다.
5. 같은 이메일로 설정 명령을 다시 실행하면 이전 로그인 세션은 무효화되고 새 비밀번호로 로그인할 수 있다.

서버를 다른 포트로 실행하면 `.env.local`의 URL도 맞춰야 한다. `localhost`와 `127.0.0.1`은 서로 다른 출처이므로 설정한 주소로 접속한다. 인증을 설정하지 않으면 공개 화면은 동작하며 로그인 화면에 준비 안내가 나온다.

## 저장 구조와 보호 범위

`identity.users`는 계정과 role, `user_accounts`는 라이브러리의 credential 및 비밀번호 해시, `sessions`는 로그인 토큰과 만료를 저장한다. `verifications`는 라이브러리의 인증 확인용 테이블, `rate_limits`는 요청 제한 기록이다. 세션·비밀번호 해시는 공개 족보 데이터와 별도이며 조회 API에 노출하지 않는다. 인증 라이브러리와의 호환을 위해 이 스키마의 열 이름은 camelCase를 유지한다.

Better Auth 1.7.28을 사용한다. 비밀번호 해시·세션 쿠키 서명·출처 검사는 라이브러리가 처리한다. 쿠키는 HttpOnly·SameSite=Lax이며 HTTPS에서는 Secure다. 세션은 기본 8시간(`AUTH_SESSION_HOURS`, 1~168시간)이고 자동 연장·쿠키 세션 캐시는 사용하지 않는다.

직접 실행하는 로컬 서버에서는 로그인 제한을 공통 버킷으로 분당 10회 적용한다. 사용자 입력의 전달 IP 헤더를 신뢰하지 않는다. 배포 프록시가 클라이언트 값을 덮어쓰고 서버에 직접 접근할 수 없을 때만 `AUTH_PROXY_IP_HEADER`를 설정한다. 그 전에는 공통 제한이 유지된다.

`authorize()`는 서버 세션으로 역할을 검사하고, 쓰기 작업에서는 출처도 검사한다. T023·T024의 변경 API는 반드시 이 함수를 호출하고 반환된 user.id를 변경 이력의 작업자로 사용해야 한다. 현재 인물 편집 API는 아직 없으며 `/api/admin/status`로 관리자 접근을 검증한다.

## 자동 검증

```bash
cd review-web
node scripts/verify-auth.mjs
npm run build
```

인증 검증은 임시 DB에 실제 인증 라이브러리를 연결하여 로그인·가입 차단·권한·변조 쿠키·출처·로그아웃·만료·비밀번호 재설정·요청 제한을 검사하고 DB를 삭제한다. 실제 족보 자료는 변경하지 않는다. 전체 마이그레이션 검증은 루트에서 `.venv/bin/python scripts/verify_db_schema.py`로 실행한다.
