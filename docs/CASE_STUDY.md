# VetChart engineering case study

## Problem

VetChart began as a broad veterinary EMR prototype, but a successful demo build did not prove that its authentication transitions, role-aware navigation, persisted UI preferences, data-retention behavior, or operational paths were trustworthy. The important engineering problem was therefore not adding another screen. It was identifying which claims the repository could support and adding evidence around the failure-prone boundaries.

## Decision

- Keep the default in-memory mode for a fast local demo while making Prisma/PostgreSQL an explicit opt-in persistence mode.
- Treat clinical and billing relationships as retained records: core Prisma relations use restrictive deletes, and API routes reject destructive parent deletion when dependent records exist.
- Keep the authentication limitation visible. JWT login still uses seeded demo users; it is not described as production authentication or complete endpoint-level RBAC.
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
- Server: 11 `node:test` workflow, mapping, date, and migration-contract tests, all passing.
- Total: 34 deterministic tests across frontend and server.
- Static and build gates: ESLint, both TypeScript projects, Vite production build, Prisma Client generation, and Prisma schema validation all passing.
- Dependency audits: 0 reported vulnerabilities in both root and server dependency trees.
- Browser: Chrome desktop at 1310×1149 and mobile at 390×844; meaningful content rendered, role-gated Clinic Analytics navigation worked, the failed-login state recovered, and no relevant console warning or error remained.
- Responsive regression: authenticated mobile document width now equals the 390px viewport; before the fix it expanded to 615px.

The server suite separately checks workflow-state validation. Browser smoke testing should confirm the login page at desktop and mobile sizes, a failed-login recovery path with a mocked or local API, page identity, non-blank rendering, console health, and absence of a framework error overlay.

## Limits

- The default data store is process memory and resets when the server restarts.
- Prisma mode covers clinic workflow entities, but runtime authentication still reads the seeded in-memory user store.
- Role-aware navigation is a UI guard, not a replacement for endpoint-level authorization.
- Seeded credentials and permissive demo networking are for local, resettable fake data only. The server and database ports must not be exposed as a shared backend without endpoint RBAC, login rate limits, strict CORS, and production secret management.
- Bill numbering is count-based and is not safe evidence of concurrency-ready sequencing.
- The test layer does not yet exercise a real PostgreSQL container, full create-to-bill browser workflow, PDF output, accessibility auditing, or multi-browser compatibility.
- This is a portfolio/prototype EMR and is not positioned as a production- or compliance-ready clinical system.

## Learning

The main lesson is that production-minded engineering is demonstrated by explicit boundaries, not by broad feature claims. A reliable system must delay visible state until authentication is known, reject destructive data operations when evidence is incomplete, validate persisted client state before using it, and make untested limitations easy to find. The quality recovery also showed that passing builds, lint, type checks, dependency audits, server tests, frontend tests, and rendered browser checks each answer different questions; none is a substitute for the others.
