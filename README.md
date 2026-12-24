# VetChart

**A full-stack veterinary EMR prototype with a React interface, Express API,
optional Prisma/PostgreSQL persistence, and an explicit read-only public-demo
boundary.**

[![CI](https://github.com/Eddie000321/vet-chart/actions/workflows/ci.yml/badge.svg)](https://github.com/Eddie000321/vet-chart/actions/workflows/ci.yml)
![Tests](https://img.shields.io/badge/tests-77_passing-587812)
![TypeScript](https://img.shields.io/badge/TypeScript-frontend-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-Vite-087EA4?logo=react&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-Express-339933?logo=node.js&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Prisma-4169E1?logo=postgresql&logoColor=white)

VetChart demonstrates appointments, owner and patient management, medical
records, billing, and role-aware UI flows. It also includes health checks,
Prometheus metrics, backup/restore helpers, performance probes, and a guarded
shared-demo operating mode.

## Demo

The video below uses fictional, resettable demo data.

https://github.com/user-attachments/assets/47b17f21-94da-4dab-8e8c-6eb4d71cba43

## At a glance

| Area | Current state |
| --- | --- |
| Frontend | React, TypeScript, Vite, role-aware workflows |
| Backend | Express REST API with JWT demo sessions and request logging |
| Persistence | In-memory by default; Prisma/PostgreSQL for clinic workflow entities |
| Verification | 39 frontend and 38 server tests, plus lint, typecheck, build, and dependency audits |
| Operations | Health, metrics, backup/restore, and k6 performance probes |
| Shared demo | Fail-closed read-only mutations when `NODE_ENV=production` |
| Boundary | Portfolio prototype; not production- or compliance-ready |

## Runtime shape

```mermaid
flowchart LR
    UI[React + TypeScript] --> API[Express API]
    API --> Memory[In-memory demo store]
    API -->|PERSIST=prisma| Prisma[Prisma]
    Prisma --> PostgreSQL[(PostgreSQL)]
    API --> Metrics[Health + Prometheus metrics]
    Guard[Production demo guard] --> API
```

> Current status
>
> - Backend defaults to in-memory demo data for fast local runs.
> - `PERSIST=prisma` switches owners, patients, medical records, appointments, and bills to Prisma/PostgreSQL.
> - Authentication still uses the seeded demo user store; Prisma `User` is modeled and seeded, but runtime login is not fully DB-backed yet.
> - Frontend uses TypeScript; backend is JavaScript.
> - This is a portfolio/prototype system, not a production-ready or compliance-ready EMR.

> Demo safety boundary
>
> Seeded credentials and resettable fictional data are for demonstration only. When `NODE_ENV=production`, the API is fail-closed read-only: login and GET/HEAD/OPTIONS requests remain available, while POST/PUT/PATCH/DELETE requests return `403 PUBLIC_DEMO_READ_ONLY`. Detailed GET diagnostics return 404 by default; the mutating DB probe is already covered by the 403 boundary. Never set `ALLOW_PUBLIC_MUTATIONS=true` on a shared demo, and never use real clinical data. This safety guard does not replace endpoint RBAC, login rate limiting, strict CORS, audit history, or production secret management.

## 🚀 Features

### App Capabilities
- Appointment scheduling with daily/weekly views
- Patient and owner management with recent activity
- Medical records with PDF export
- Billing with itemized invoices
- Authentication (JWT), role‑aware UI, and a role check on every API write
- Dashboard with quick stats

### Technical Highlights
- Clean REST API with JWT auth and request logging
- Prometheus metrics (`/metrics`) and explicit DB health (`/api/db/health`) for local/operator-enabled diagnostics
- Vite dev server with proxy and fast HMR
- Docker Compose for repeatable local environments
- Deterministic frontend regression tests for session recovery, role-derived navigation, and persisted quick actions

See [`docs/CASE_STUDY.md`](docs/CASE_STUDY.md) for the problem, engineering decisions, verification evidence, known limits, and learning outcomes.

## 🛠️ Stack

### Frontend
- React 18, TypeScript, Vite, Tailwind CSS, lucide-react

### Backend
- Node.js, Express, jsonwebtoken, bcryptjs, morgan, prom-client, pg
- Prisma/PostgreSQL mode for clinic workflow entities; demo auth still uses the in-memory user store

### Infrastructure & Tooling
- PostgreSQL (Docker)
- Docker & Docker Compose
- ESLint, Vitest, React Testing Library, PostCSS, Concurrently

## Prerequisites

- Node.js 24 LTS and npm
- Docker Desktop (includes Docker Compose)

## Installation

1) Clone

```bash
git clone https://github.com/Eddie000321/vet-chart.git
cd vet-chart
```

2) Backend deps

```bash
cd server
npm install
```

3) Start database (choose one)

- Local Compose (DB only for local Node server):

  ```bash
  cd ..
  docker compose up -d db
  ```

- Full Compose (server + db):

  ```bash
  cd ..
  docker compose up -d
  # server: container 3001 → host 3002
  ```

4) Frontend deps (project root)

```bash
npm install
```

5) Optional: Prisma migrations (schema only)

```bash
cd server
npx prisma migrate dev --name init
cd ..
```

## Running

- Full local dev (Node backend + frontend):

  ```bash
  npm run dev:full
  # backend: http://localhost:3001, frontend: http://localhost:5173
  ```

- Run separately:

  ```bash
  cd server && npm run dev   # backend only
  npm run dev                # frontend only (from project root)
  ```

### Verification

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

The Node.js 24 workflow in [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs these test, static-analysis, build, Prisma, and dependency-audit gates for pushes and pull requests to `master`.

### Default Login (demo)

- Username: `admin@vetchart.com`
- Password: `password`

`vet@vetchart.com` (veterinarian) and `staff@vetchart.com` (front desk) use the same password and show the role limits: only veterinarians write medical records, and only administrators delete owners, patients, or bills.

### Environment

- `server/.env`
  - `JWT_SECRET=<strong-local-secret>` (required for direct server runs; the server aborts if missing)
  - `DATABASE_URL=postgresql://user:password@localhost:5434/mydb`
  - Optional pool tuning: `PGPOOL_MAX`, `PGPOOL_CONN_TIMEOUT`, `PGPOOL_IDLE`
  - `NODE_ENV=production` enables the fail-closed shared-demo boundary.
  - `ALLOW_PUBLIC_MUTATIONS=true` explicitly disables the production read-only guard. This is dangerous and must not be used on a shared demo.
  - `ALLOW_PUBLIC_DIAGNOSTICS=true` exposes detailed health, metrics, and read-only DB diagnostics in production. The write probe additionally requires `ALLOW_PUBLIC_MUTATIONS=true`; neither flag belongs on a shared demo.
- Docker Compose supplies `dev-change-me` only as a local demo fallback. Do not reuse that value or the sample database credentials in a shared or production deployment.
- Frontend proxy
  - Local Node backend: default proxy `http://localhost:3001`
  - Docker server: set root `.env` → `VITE_API_TARGET=http://localhost:3002`

### Heroku Source Process Contract

- Root `Procfile`: `web: npm start`
- Root `start` delegates to `server/start`.
- `heroku-postbuild` installs the nested server package and generates Prisma Client.
- This process serves only the API. It neither builds nor serves the React screens, so a public demo also needs a home for `dist/`.
- This is source-level process wiring only. The live Heroku app is currently in Maintenance Mode (HTTP 503), so config vars, maintenance state, dyno formation, and a successful release remain external deployment HOLD items.
- Any future shared demo must keep `NODE_ENV=production`, `ALLOW_PUBLIC_MUTATIONS=false`, and `ALLOW_PUBLIC_DIAGNOSTICS=false`.

### Database-backed Mode (UI wired to Postgres)

- Toggle persistence by environment variable:
  - `PERSIST=prisma` to use Prisma/Postgres for owners, patients, medical records, appointments, and bills.
- One-time setup:
  ```bash
  cd server
  npm install
  npx prisma migrate dev --name init
  npm run seed:prisma   # optional small seed for UI
  ```
- Run with DB mode:
  ```bash
  # local
  PERSIST=prisma JWT_SECRET=replace-with-a-strong-local-secret DATABASE_URL=postgresql://user:password@localhost:5434/mydb npm run dev
  # or via docker compose (server only)
  PERSIST=prisma docker compose up -d server
  ```

### Docker (Server + DB)

- Build and run server + db:
  ```bash
  docker compose up -d --build db server
  ```
- Access:
  - Backend: http://localhost:3002
  - Health: http://localhost:3002/api/health
  - DB health: http://localhost:3002/api/db/health
  
If you enable DB-backed mode:
  ```bash
  # run migrations + optional seed once
  cd server && npx prisma migrate deploy && npm run seed:prisma
  # start server using DB
  cd .. && PERSIST=prisma docker compose up -d server
  ```

## Observability

- Health: `GET /api/health` (production default returns only `{"status":"ok"}`)
- Metrics (Prometheus): `GET /metrics` (local by default; production requires `ALLOW_PUBLIC_DIAGNOSTICS=true`)
- DB health/probes: `GET /api/db/health`, `GET /api/db/test-scan`, `POST /api/db/test-write` (production defaults: GET diagnostics 404, write probe 403)
- `GET /api/db/test-scan` never creates schema. If `db_probes` is absent it returns `404 not_initialized`; only the explicit POST write probe may initialize that synthetic table.

Local Prometheus tip

- Scrape `http://localhost:3001/metrics` (or `3002` if Docker server). Example metrics include `http_request_duration_seconds` (by method/code) and DB ping histograms.

## Operations

- Backup: `DATABASE_URL=postgres://user:password@localhost:5434/mydb ./scripts/db-backup.sh`
- Restore: `DATABASE_URL=postgres://user:password@localhost:5434/mydb ./scripts/db-restore.sh backups/<file>.dump --force`
- Guides: `ops/backup-restore.md`, `ops/db-maintenance.md`

## Performance & DB Experiments

- k6 scenarios: `k6/scenarios/*.js` (baseline/pool‑small/pool‑large)
  - Example: `k6 run -e BASE_URL=http://localhost:3001 -e RATE=30 -e DURATION=2m k6/scenarios/probe_base.js`
- Indexing exercise (created_at sort): see `sql/indexing/`
  - Before: `psql $DATABASE_URL -f sql/indexing/explain_scan_before.sql`
  - Create:  `psql $DATABASE_URL -f sql/indexing/create_idx_db_probes_created_at.sql`
  - After:  `psql $DATABASE_URL -f sql/indexing/explain_scan_after.sql`
  - Cleanup: `psql $DATABASE_URL -f sql/indexing/drop_idx_db_probes_created_at.sql`
- Summary template: `docs/DBRE_EVIDENCE.md`

## Project Structure

```
vet-chart/
├── server/              # Backend (Express, PG; Prisma schema present)
│  └── prisma/           # Prisma schema and migrations
├── src/                 # Frontend (React + TS)
├── k6/                  # Load/perf tests
├── sql/indexing/        # SQL for EXPLAIN/index experiments
├── ops/                 # Ops guides (backup/restore, maintenance)
├── docs/                # Learning notes and DBRE evidence
└── docker-compose.yml   # Compose config (db + optional server)
```

## Limitations & Roadmap

- Default runtime uses in-memory demo data; use `PERSIST=prisma` for DB-backed clinic entities.
- Production defaults to a read-only API and hidden detailed diagnostics; the explicit mutation/diagnostic override flags are operator escape hatches, not evidence of production authorization.
- Heroku process discovery is now explicit in source, but the live app remains Maintenance 503 and is not claimed as a working deployment.
- Demo auth is JWT-based but still reads seeded in-memory users; migrating login/session lookup to Prisma `User` is a remaining step.
- Every write endpoint checks the roles in the JWT (`server/lib/authorization.js`). Reads stay open to every signed-in user, and a role change applies at the next sign-in.
- Prisma delete relations use `Restrict` for core clinical/financial records. Both persistence modes reject owner deletion when patients or bills exist and patient deletion when medical records, appointments, or bills exist. Soft delete/audit trail is still planned.
- Bill numbers come from a PostgreSQL sequence in DB mode, so they are never repeated but can have gaps. Existing databases need `npx prisma migrate deploy` once.
- Add PostgreSQL-backed integration tests, rate limiting, stricter CORS, and documented benchmark result captures.

## Contributing & License

- See `CONTRIBUTING.md` for guidelines.
- Licensed under the terms in `LICENSE`.

## Database Schema Note

- Default runtime: in-memory store for fast demos.
- DB-backed runtime: `PERSIST=prisma` uses `server/prisma/schema.prisma` for owners, patients, medical records, appointments, and bills.
- Retention guard: core owner/patient/medical/billing relations use `Restrict` in the Prisma schema so clinical and financial records are not silently removed by cascade deletes.
- Known modeling gap: `Bill.medicalRecordIds` is still a string array rather than a join table, so FK-level integrity for bill-to-record links remains future work.


## 🎯 Development Experience & Learning Outcomes

This project demonstrates proficiency in:

### **Full-Stack Development**
- **Frontend Architecture**: Component-based design with React hooks and context patterns
- **Backend API Design**: RESTful endpoints with proper error handling and validation
- **Database Management**: Schema design, relationships, and query optimization
- **Authentication Flow**: JWT-based demo sessions whose roles control both the UI and the write endpoints

### **Modern Development Practices**
- **Type Safety**: TypeScript frontend contracts plus explicit runtime validation at selected JavaScript API boundaries
- **Code Quality**: ESLint configuration and consistent code standards
- **Version Control**: Git workflow with meaningful commit messages
- **Containerization**: Docker setup for consistent development environments

### **Problem-Solving & Architecture**
- **Data Modeling**: Designed normalized database schema for complex healthcare relationships
- **State Management**: Implemented efficient state patterns for user authentication and data flow
- **API Integration**: Created centralized service layer for clean separation of concerns
- **Performance Optimization**: Implemented lazy loading and optimized bundle splitting

### **Industry-Relevant Skills**
- **Healthcare Domain Knowledge**: Understanding of EMR workflow requirements and data-retention caveats
- **Scalable Architecture**: Monorepo structure with clear separation between frontend and backend
- **Operational Practice**: Docker containerization, health checks, metrics, DB probes, backup/restore notes, and load-test scripts
- **User Experience**: Responsive design with intuitive workflows for healthcare professionals

## 🔗 Repository

- **Source**: [github.com/Eddie000321/vet-chart](https://github.com/Eddie000321/vet-chart)

---

## Contributing

Contributions are welcome! Please see the `CONTRIBUTING.md` for details on how to contribute.

## License

This project is licensed under the MIT License - see the `LICENSE` file for details.
