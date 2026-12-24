# VetChart Implementation Audit - 2026-05-19

## Resume-Safe Positioning

VetChart is a portfolio full-stack veterinary EMR system/prototype. It is strong evidence for React, Express, JWT-based demo auth, Prisma/PostgreSQL mode, appointment/records/billing workflows, metrics, DB health probes, k6 scenarios, and operational documentation.

Do not describe it as a production-ready, compliance-ready, or fully RBAC-enforced EMR.

## Confirmed Implementation Scope

- Frontend: React/TypeScript/Vite clinic workflows for owners, patients, medical records, appointments, billing, dashboards, and settings.
- Backend: Express API with JWT middleware, request logging, health checks, Prometheus metrics, and DB health/probe endpoints.
- Persistence:
  - Default mode uses in-memory demo data.
  - `PERSIST=prisma` uses Prisma/PostgreSQL for owners, patients, medical records, appointments, and bills.
  - Runtime auth still reads the seeded in-memory demo users.
- Data model: Prisma models exist for `User`, `Owner`, `Patient`, `MedicalRecord`, `Appointment`, and `Bill`.
- Load/DB evidence: k6 scenarios, DB probe routes, SQL indexing exercises, and synthetic seed scripts exist.

## Improvements Applied

- Added server-side validation helpers for patient, appointment, and bill status values.
- Added Node test coverage for the validation rules.
- Added route-level status validation for patient updates, appointment create/update/status changes, and bill create/update flows.
- Changed Prisma delete relations from cascade to restrict for core owner, patient, medical-record, appointment, and bill relationships so record retention is safer by default.
- Added matching dependency-conflict guards in both persistence modes for owner and patient deletion, plus in-memory appointment-to-bill `SetNull` behavior.
- Added a production fail-closed read-only middleware and separate default-hidden diagnostics guard for accidental public demo exposure.
- Added strict bill array mapping so malformed `medicalRecordIds` and `items` cannot reach Prisma.
- Added an explicit root Procfile/start/postbuild contract for the nested server package; live Heroku release state remains unverified and currently returns Maintenance 503.
- Updated README wording to remove the obsolete "Prisma not wired" statement and clarify current DB-backed mode.

## Remaining Gaps

- Login and `/api/auth/me` still use in-memory users rather than Prisma `User`.
- Endpoint-level RBAC is not complete. (Closed 2026-12-24: every write route checks a role policy.)
- `Bill.medicalRecordIds` should become a join table for FK integrity.
- Bill number generation should move from count-based logic to a DB-backed sequence. (Closed 2026-12-24.)
- Soft delete and audit trail are still planned.
- k6/DBRE benchmark result values should be recorded only after actual runs.
