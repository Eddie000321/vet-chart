const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');

test('server installs the production mutation guard before API routes', () => {
  const guardIndex = source.indexOf('app.use(publicMutationGuard)');
  const jsonParserIndex = source.indexOf('app.use(express.json())');
  const firstApiRouteIndex = source.indexOf("app.get('/api/health'");

  assert.notEqual(guardIndex, -1);
  assert.ok(guardIndex < jsonParserIndex);
  assert.ok(guardIndex < firstApiRouteIndex);
});

test('database and metrics diagnostics all use the diagnostics guard', () => {
  for (const route of [
    "app.get('/api/db/health', diagnosticsGuard,",
    "app.get('/metrics', diagnosticsGuard,",
    "app.post('/api/db/test-write', diagnosticsGuard, authenticateToken,",
    "app.get('/api/db/test-scan', diagnosticsGuard, authenticateToken,",
  ]) {
    assert.ok(source.includes(route), `missing diagnostics guard: ${route}`);
  }
});

test('GET DB scan never initializes schema while POST write owns initialization', () => {
  const writeStart = source.indexOf("app.post('/api/db/test-write'");
  const scanStart = source.indexOf("app.get('/api/db/test-scan'");
  const serverStart = source.indexOf('// Initialize database and start server');
  const writeRoute = source.slice(writeStart, scanStart);
  const scanRoute = source.slice(scanStart, serverStart);

  assert.match(writeRoute, /await ensureProbeTable\(\)/);
  assert.doesNotMatch(scanRoute, /ensureProbeTable\(/);
  assert.match(scanRoute, /err\.code === '42P01'/);
  assert.match(scanRoute, /status: 'not_initialized'/);
});

test('retained dependency checks are wired into both owner and patient deletes', () => {
  assert.match(
    source,
    /app\.delete\('\/api\/owners\/:id'[\s\S]*?getOwnerDeleteConflict\([\s\S]*?DEPENDENCY_CONFLICT_STATUS/
  );
  assert.match(
    source,
    /app\.delete\('\/api\/patients\/:id'[\s\S]*?getPatientDeleteConflict\([\s\S]*?DEPENDENCY_CONFLICT_STATUS/
  );
});
