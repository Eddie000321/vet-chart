# VetChart engineering case study

## Problem

VetChart began as a broad veterinary EMR prototype, but a successful demo build did not prove that its authentication transitions, role-aware navigation, persisted UI preferences, data-retention behavior, or operational paths were trustworthy. The important engineering problem was therefore not adding another screen. It was identifying which claims the repository could support and adding evidence around the failure-prone boundaries.

## Decision

- Keep the default in-memory mode for a fast local demo while making Prisma/PostgreSQL an explicit opt-in persistence mode.
- Treat clinical and billing relationships as retained records: core Prisma relations use restrictive deletes, and API routes reject destructive parent deletion when dependent records exist.
- Keep the authentication limitation visible. JWT login still uses seeded demo users; it is not described as production authentication.
- Decide every write on the server: each write route names a role policy, and a test fails when a new route has none. The UI only hides buttons that the API would refuse.
- Make production fail closed for shared demos: session bootstrap and reads remain available, every other mutating method returns 403 unless a dangerous explicit override is set, and detailed diagnostics stay hidden behind a separate opt-in.
- Keep diagnostic GETs semantically read-only: DB scan never creates its probe table and returns `404 not_initialized` until the explicitly mutating write probe initializes it.
- Hold the authenticated UI in a loading state until a stored token is verified. If verification fails, remove the stale token and recover to the signed-out state.
- Derive administrator navigation from verified role state, and initialize versioned persisted quick actions synchronously with schema-safe defaults to avoid a post-render preference flash.
- Keep portfolio analytics deterministic and label them as fictional sample data so screenshots remain reproducible and are not mistaken for live clinic reporting.
- Collapse the fixed sidebar into a horizontally scrollable mobile navigation rail and compact the authenticated header so a 390px viewport does not force document-level horizontal scrolling.
- Mock API boundaries in frontend tests so session and UI-state regressions are deterministic and do not require a database or live server.

## Verification

The repeatable local verification commands are:

```bash
npm test
npm run lint
npm run typecheck
npm run build
npm audit --audit-level=high
npm --prefix server audit --audit-level=high
npm --prefix server run prisma:generate
```

The frontend suite covers:

- no-token startup without an unnecessary session request;
- pending session recovery without a sign-in flash;
- expired-token cleanup and signed-out recovery;
- role-derived visibility of clinic analytics;
- persisted quick-action rendering on the first meaningful screen;
- malformed persisted preferences falling back to safe defaults.

The responsive smoke check also verifies that the authenticated dashboard stays within a 390px document viewport while the navigation rail retains access to every role-permitted destination.

### Evidence snapshot — 2026-07-09

- Frontend: 23 Vitest/React Testing Library tests across 7 files, all passing.
- Server: 26 `node:test` safety, retention, process-contract, workflow, mapping, date, and migration-contract tests, all passing.
- Total: 49 deterministic tests across frontend and server.
- Static and build gates: ESLint, both TypeScript projects, Vite production build, Prisma Client generation, and Prisma schema validation all passing.
- Dependency audits: 0 reported vulnerabilities in both root and server dependency trees.
- Browser: Chrome desktop and 390×844 mobile; production-mode login and reads worked, an attempted patient creation remained in the form with the visible `Public demo is read-only` error, and no relevant console warning or error remained.
- Responsive regression: authenticated dashboard, patient list, and blocked add-patient flow all stay within the 390px document viewport; before the original fix the dashboard expanded to 615px.
- HTTP safety smoke: production default returned 200 for health/login/session/reads, 403 for mutations, and 404 for detailed diagnostics. The explicit override test reached the underlying route only when both flags were set.

### Update — 2026-12-24

- Frontend: 39 tests, including the buttons each role sees. Server: 38 tests, including a run of the real server signed in as administrator, veterinarian, and staff.
- PostgreSQL: with the previous count-based numbering, creating a bill failed after an earlier one was deleted. With the sequence, 20 simultaneous requests received 20 different numbers, and numbering continued after existing bills.
- Dependency audits: 0 reported vulnerabilities in both trees again.

The server suite separately checks workflow-state validation, production safety middleware, dependency conflicts, malformed bill arrays, and migration wiring. Browser smoke testing should confirm page identity, non-blank rendering, authenticated reads, a visible read-only mutation error, console health, and absence of a framework error overlay.

## Limits

- The default data store is process memory and resets when the server restarts.
- Prisma mode covers clinic workflow entities, but runtime authentication still reads the seeded in-memory user store.
- Role checks read the signed token, so a changed role applies at the next sign-in. Reads are not limited by role.
- Production's read-only middleware prevents accidental shared-demo mutations by default, and detailed diagnostics are hidden by default. The explicit override flags must not be enabled on a public demo.
- Seeded credentials, permissive CORS, and fictional data still do not support real clinical use.
- The root Heroku process contract is defined and tested, but the live Heroku app is in Maintenance Mode (HTTP 503); external config, formation, and release verification remain HOLD.
- Bill numbers are unique but not gapless: a deleted or failed bill leaves its number unused.
- The test layer does not yet exercise a real PostgreSQL container, full create-to-bill browser workflow, PDF output, accessibility auditing, or multi-browser compatibility.
- This is a portfolio/prototype EMR and is not positioned as a production- or compliance-ready clinical system.

## Learning

The main lesson is that production-minded engineering is demonstrated by explicit boundaries, not by broad feature claims. A reliable system must delay visible state until authentication is known, reject destructive data operations when evidence is incomplete, validate persisted client state before using it, and make untested limitations easy to find. The quality recovery also showed that passing builds, lint, type checks, dependency audits, server tests, frontend tests, and rendered browser checks each answer different questions; none is a substitute for the others.
