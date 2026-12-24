# VetChart 학습/운영 가이드 (KR)

최종 업데이트: 2026-07-09

이 문서는 VetChart에 구현된 범위와 아직 검증되지 않은 운영 경계를 학습 관점에서 구분합니다.

## 1) 현재 범위

- 목적: 수의병원 EMR 워크플로우의 풀스택 포트폴리오 프로토타입. 프론트엔드는 React/TypeScript/Vite, 백엔드는 Node.js/Express JavaScript로 구성됩니다.
- 인증: JWT Bearer 데모 세션. 쓰기 API는 모두 토큰의 역할을 확인합니다(`server/lib/authorization.js`). 진료 기록은 수의사만 쓰고, 보호자·환자·청구서는 관리자만 삭제합니다. 조회는 역할로 나누지 않습니다.
- 데이터: 기본은 재시작 시 초기화되는 인메모리 데모입니다. `PERSIST=prisma`는 보호자·환자·진료기록·예약·청구 엔티티를 Prisma/PostgreSQL에 저장하지만 인증 사용자는 아직 시드 데모 저장소를 사용합니다.

> 안전 경계: `NODE_ENV=production`에서는 로그인/조회만 허용하고 변경 메서드는 기본 403, 상세 GET 진단 경로는 기본 404입니다. 공유 데모에서 `ALLOW_PUBLIC_MUTATIONS=true`를 사용하지 마세요. 이 차단은 endpoint RBAC이 아니며 실제 임상 데이터 사용을 허용하지 않습니다.

## 2) 구현된 엔지니어링 범위

- 관측성: 최소 `GET /api/health`, 로컬/명시적 운영자 opt-in 전용 `GET /metrics`와 PostgreSQL health/probe 경로.
- 프론트엔드: 세션 복구, 역할 메뉴, 저장 설정, 핵심 UI 회귀 테스트.
- 서버: production read-only/diagnostics guard, workflow status validation, 요청 필드 mapping, 날짜 정규화, retention migration 계약 테스트.
- 데이터 보존: 보호자는 환자/청구서, 환자는 진료기록/예약/청구서가 남아 있으면 두 저장 모드 모두 409로 삭제를 거부합니다. Soft delete/audit trail은 아직 한계입니다.
- 재현성: Node 24 GitHub Actions에서 test, lint, typecheck, build, Prisma generate/validate, dependency audit를 실행합니다.
- 컨테이너: Node 24 Alpine, `npm ci`, Prisma Client fail-closed 생성, `.dockerignore`의 시크릿/백업 제외.

상세한 문제·설계 결정·검증·한계·학습은 [`CASE_STUDY.md`](CASE_STUDY.md)를 참고하세요.

## 3) 로컬 실행

```bash
# 서버
cd server
npm ci
JWT_SECRET=<strong-local-secret> npm run dev

# 프론트엔드
cd ..
npm ci
npm run dev
```

- 로컬 Node 서버는 기본 `3001`, Docker Compose의 서버는 host `3002` → container `3001`을 사용합니다.
- 프론트 proxy는 `VITE_API_TARGET`으로 변경할 수 있습니다.
- Docker Compose의 `dev-change-me`는 로컬 데모 fallback일 뿐이며 공유 배포에서 사용하지 않습니다.
- production에서는 `ALLOW_PUBLIC_MUTATIONS`와 `ALLOW_PUBLIC_DIAGNOSTICS`를 기본 unset/false로 유지합니다.
- 루트 `Procfile`과 npm start/postbuild는 Heroku 실행 소스 계약만 정의합니다. 현재 live 앱은 Maintenance 503이므로 배포 완료로 표현하지 않습니다.

## 4) 검증 명령

```bash
npm test
npm run lint
npm run typecheck
npm run build
npm audit --audit-level=high
npm --prefix server audit --audit-level=high
npm --prefix server run prisma:generate
(cd server && npx prisma validate)
```

이 게이트들은 각각 다른 질문에 답합니다. 테스트 통과는 PostgreSQL 실행, 브라우저 E2E, PDF 출력, 접근성, 성능 한계까지 자동으로 증명하지 않습니다.

## 5) 관측성과 DB 학습 도구

- Health: `GET /api/health` (production 기본은 최소 상태만 반환)
- Metrics: `GET /metrics` (production 기본 404)
- DB health/probe: `GET /api/db/health`, `GET /api/db/test-scan`, `POST /api/db/test-write` (production 기본 404/403)
- GET scan은 테이블을 만들지 않으며 `db_probes`가 없으면 `404 not_initialized`를 반환합니다. 합성 probe 테이블 초기화는 명시적 POST write 경로만 담당합니다.
- Backup example: `DATABASE_URL=... ./scripts/db-backup.sh`
- Restore example: `DATABASE_URL=... ./scripts/db-restore.sh backups/<file>.dump --force`
- 인덱스/풀 실험: `sql/indexing/`, `k6/scenarios/`, [`DBRE_EVIDENCE.md`](DBRE_EVIDENCE.md)

이 도구는 학습용 예제입니다. 실제 PHI/PII, 공유 DB, 상용 환경에서 사용하지 마세요. 백업/복구 문서와 스크립트 존재는 암호화, 접근 통제, RTO/RPO, HIPAA, SOC 2 준수 증거가 아닙니다.

## 6) 성능 실험 증거 규칙

- 현재 공개 리포지토리에는 실행 날짜·환경·commit SHA·원본 output을 갖춘 벤치마크 결과가 없습니다.
- RPS, p95/p99, 실패율, RTO/RPO를 완료 성과로 인용하지 않습니다.
- 결과를 추가할 때는 commit SHA, Node/PostgreSQL/k6 버전, 하드웨어, dataset, 시작/종료 시간, 원본 summary를 같이 보존해야 합니다.
- `docs/DBRE_EVIDENCE.md`의 수치란과 `docs/TEST_PLAN_KR.md`의 수용 기준은 실행 템플릿이지 현재 달성값이 아닙니다.

## 7) 포트폴리오 표현 경계

코드와 재현 가능한 검증으로 보여줄 수 있는 내용:

- React/TypeScript UI, Express API, Prisma opt-in persistence, health/metrics, 백업/복구 예제
- 세션/역할 UI/저장 설정/요청 mapping/production read-only/retention 계약 테스트
- Node 24 CI 정의와 재현 명령

현재 증거로 주장하지 말아야 할 내용:

- MTTR 개선, 벤치마크 수치, RTO/RPO 달성
- HIPAA/SOC 2 준수, 프로덕션 동등성, 완전한 RBAC
- 실제 임상 데이터 안전성이나 통화 금액 정확성

## 8) 다음 검증 순서

1. Prisma schema와 실제 migration의 FK 정책을 일치시키고 PostgreSQL 통합 테스트를 추가합니다.
2. Login rate limit, strict CORS, 운영자 전용 진단 인증을 구현합니다.
3. 청구 금액 무결성, soft delete/audit trail, PDF 출력을 검증합니다.
4. 실행 환경과 원본 output을 포함한 성능/복구 결과만 증거로 추가합니다.

이 문서는 학습용 요약입니다. 검증된 현재 범위와 한계는 [`CASE_STUDY.md`](CASE_STUDY.md), 구조 요약은 루트의 [`PROJECT_ANALYSIS.md`](../PROJECT_ANALYSIS.md)를 참고하세요.
