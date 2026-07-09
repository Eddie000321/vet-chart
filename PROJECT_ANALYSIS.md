# VetChart EMR System – 현재 기술 스냅샷

최종 업데이트: 2026-07-09

## 개요
- 목적: 수의병원 EMR(전자 의무기록) 워크플로우의 풀스택 프로토타입. 프론트엔드(React/TS/Vite/Tailwind) + 백엔드(Node/Express)로 구성되며 데모 인증, UI 역할 표시, 환자·보호자·진료기록·예약·청구 기능을 포함합니다.
- 현재 상태: 기본 모드는 빠른 데모를 위한 인메모리 저장소이며, `PERSIST=prisma`로 보호자·환자·진료기록·예약·청구 엔티티를 Prisma/PostgreSQL에 저장할 수 있습니다. 인증 사용자는 아직 시드 데모 저장소를 사용합니다.
- 안전 경계: `NODE_ENV=production`에서는 로그인과 조회만 허용하고 모든 변경 요청을 기본 403으로 거부하며, 상세 GET 진단 경로는 기본 404로 숨깁니다. 공개 데모에서는 `ALLOW_PUBLIC_MUTATIONS=true`를 설정하면 안 됩니다. 이 경계는 endpoint RBAC을 대체하지 않으며 실제 임상 데이터에 사용할 수 없습니다.

## 기술 스택
- 프론트엔드: React 18, TypeScript, Vite, Tailwind CSS, lucide-react, date-fns, jsPDF(진료기록 PDF 생성)
- 백엔드: Node.js + Express, JWT 인증, bcrypt 비밀번호 해시
- DB: 기본은 인메모리, 선택적으로 Prisma/PostgreSQL 저장 모드 제공

## 구조(요약)
- 루트
  - package.json: dev, test, lint, typecheck, build, preview
  - vite.config.ts: /api → http://localhost:3001 프록시 설정
  - src/: 컴포넌트, 컨텍스트, 서비스(API 래퍼), 타입, 유틸(PDF)
  - .env: Git에서 제외되는 로컬 실행 설정
- 서버(server/)
  - index.js: Express 앱, JWT 미들웨어, 인메모리/Prisma CRUD 경로
  - prisma/schema.prisma: User/Owner/Patient/MedicalRecord/Appointment/Bill 모델 정의(PostgreSQL)
  - .env: JWT 시크릿과 Prisma/PostgreSQL 접속 설정
  - Docker: server/Dockerfile, 루트 docker-compose.yml

## 프론트엔드 세부
- 인증 흐름: src/contexts/AuthContext.tsx에서 로컬 스토리지 토큰 확인 후 /api/auth/me로 세션 복원
- 서비스 레이어: src/services/api.ts에서 엔드포인트 래핑 및 공통 헤더/에러 처리
- UI: src/App.tsx 탭 기반 레이아웃(Header/Sidebar/메인). 대시보드/보호자/환자/기록/예약/멤버/청구 모듈
- PDF: src/utils/pdfGenerator.ts에서 jsPDF로 진료기록 PDF 생성/다운로드/인쇄

## 백엔드(API) 세부
- 인증: POST /api/auth/login, GET /api/auth/me (JWT)
- 보호자: GET/POST /api/owners, GET/PUT/DELETE /api/owners/:id
- 환자: GET/POST /api/patients, GET/PUT/DELETE /api/patients/:id
- 진료기록: GET/POST /api/records, GET /api/records/patient/:patientId, PUT /api/records/:id
- 예약: GET/POST /api/appointments, PUT/DELETE /api/appointments/:id
- 청구: GET/POST /api/bills, GET/PUT/DELETE /api/bills/:id, GET /api/bills/owner/:ownerId, GET /api/bills/patient/:patientId
- 통계: GET /api/dashboard/stats
- 공개 실행 경계: production 기본은 read-only, 상세 metrics/DB probe는 별도 명시적 opt-in
- 배포 소스 계약: 루트 `Procfile`/start/postbuild가 server 설치·Prisma 생성·실행 경로를 명시하지만, live Heroku는 Maintenance 503이므로 실제 배포 성공 주장은 HOLD
- 데이터 보관: 서버 기동 시 initDB()로 더미 데이터 로드 후 메모리에 저장

## 실행
- 루트 의존성 설치: npm install
- 서버 의존성 설치: cd server && npm install
- 동시 실행: 루트에서 npm run dev:full (프론트 5173, 백엔드 3001)
- 프록시: 프론트 /api 요청은 vite.config.ts 설정으로 3001로 전달

## 주의/개선 포인트
1) 데이터 계층 경계
- 기본 인메모리 모드와 선택적 Prisma 모드를 모두 유지하므로 두 경로의 계약 통합 테스트가 더 필요
- 인증은 아직 인메모리 데모 사용자를 사용하며 endpoint 단위 RBAC은 완성되지 않음

2) 보안 및 설정
- JWT 시크릿은 직접 서버 실행 시 필수이며, Docker Compose의 기본값은 로컬 데모 전용
- CORS 전역 허용, 레이트리밋/브루트포스 방어 없음
- production 변경 차단은 공유 데모의 우발적 쓰기를 막지만 endpoint 권한 정책은 아님
- 로컬 `.env` 파일과 데이터베이스 백업은 Git/Docker build context에서 계속 제외해야 함

3) 의존성/버전/도커 구성
- 프론트엔드와 서버 의존성은 각 package에 분리되어 있으며 lockfile로 고정
- server 컨테이너는 Node 24, `npm ci`, Prisma Client fail-closed 생성을 사용

4) 테스트 범위
- 현재 프론트엔드 23개와 서버 26개, 총 49개 테스트가 있으며 PostgreSQL 실제 실행·브라우저 E2E·PDF 생성 통합 테스트는 추가 필요

## 제안 로드맵
- 백엔드 DB 연동: 스키마와 실제 migration의 FK 정책을 일치시키고 PostgreSQL 통합 테스트 추가
- 프론트-백엔드 일관화: 요청/응답 계약, 에러/로딩/필터 처리를 HTTP 통합 테스트로 검증
- 보안 강화: 환경변수 강제, CORS 제한, 레이트리밋, 비밀번호 정책 적용
- 운영 구성: Dockerfile/compose 포트/헬스체크 정리, 스크립트 정돈
- 품질: Node 24 CI에서 test/lint/typecheck/build/Prisma/audit gate 유지, PostgreSQL·브라우저 통합 커버리지 확장

## 다음 액션(옵션)
- `Restrict` 스키마 변경을 실제 migration으로 생성하고 삭제 보관 규칙 검증
- endpoint RBAC, login rate limit, strict CORS, 운영자 전용 진단 인증 추가
- 청구 DTO/날짜/금액/번호 계약과 PDF 출력 검증
