const test = require('node:test');
const assert = require('node:assert/strict');

const {
  PUBLIC_DEMO_READ_ONLY_CODE,
  createDiagnosticsGuard,
  createPublicMutationGuard,
  diagnosticsAreAllowed,
} = require('../lib/public-safety');

const runMiddleware = (middleware, req) => {
  const result = {
    body: null,
    nextCalled: false,
    statusCode: 200,
  };
  const res = {
    status(code) {
      result.statusCode = code;
      return this;
    },
    json(body) {
      result.body = body;
      return this;
    },
  };

  middleware(req, res, () => {
    result.nextCalled = true;
  });
  return result;
};

test('production is read-only by default for every mutating HTTP method', () => {
  const guard = createPublicMutationGuard({ NODE_ENV: 'production' });

  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const result = runMiddleware(guard, { method, path: '/api/patients' });
    assert.equal(result.nextCalled, false, `${method} must not reach a route`);
    assert.equal(result.statusCode, 403);
    assert.deepEqual(result.body, {
      code: PUBLIC_DEMO_READ_ONLY_CODE,
      error: 'Public demo is read-only',
    });
  }
});

test('production keeps read routes and session bootstrap available', () => {
  const guard = createPublicMutationGuard({ NODE_ENV: 'production' });

  for (const method of ['GET', 'HEAD', 'OPTIONS']) {
    const result = runMiddleware(guard, { method, path: '/api/patients' });
    assert.equal(result.nextCalled, true);
  }

  const login = runMiddleware(guard, {
    method: 'POST',
    path: '/api/auth/login',
  });
  assert.equal(login.nextCalled, true);
  assert.equal(login.statusCode, 200);
});

test('production mutations require an explicit true opt-in', () => {
  const enabled = createPublicMutationGuard({
    NODE_ENV: 'production',
    ALLOW_PUBLIC_MUTATIONS: 'true',
  });
  const disabled = createPublicMutationGuard({
    NODE_ENV: 'production',
    ALLOW_PUBLIC_MUTATIONS: 'false',
  });

  assert.equal(
    runMiddleware(enabled, { method: 'DELETE', path: '/api/bills/1' }).nextCalled,
    true
  );
  assert.equal(
    runMiddleware(disabled, { method: 'DELETE', path: '/api/bills/1' }).statusCode,
    403
  );
});

test('production detection trims whitespace and ignores case', () => {
  const mutationGuard = createPublicMutationGuard({
    NODE_ENV: '  ProDucTion  ',
  });
  const diagnosticsGuard = createDiagnosticsGuard({
    NODE_ENV: '  PRODUCTION  ',
  });

  assert.equal(
    runMiddleware(mutationGuard, {
      method: 'POST',
      path: '/api/patients',
    }).statusCode,
    403
  );
  assert.equal(
    runMiddleware(diagnosticsGuard, {
      method: 'GET',
      path: '/metrics',
    }).statusCode,
    404
  );
});

test('local and test environments remain writable for development', () => {
  for (const nodeEnv of ['development', 'test', '']) {
    const guard = createPublicMutationGuard({ NODE_ENV: nodeEnv });
    const result = runMiddleware(guard, {
      method: 'POST',
      path: '/api/patients',
    });
    assert.equal(result.nextCalled, true);
  }
});

test('production diagnostics are hidden unless independently enabled', () => {
  const hidden = createDiagnosticsGuard({ NODE_ENV: 'production' });
  const visible = createDiagnosticsGuard({
    NODE_ENV: 'production',
    ALLOW_PUBLIC_DIAGNOSTICS: 'true',
  });
  const local = createDiagnosticsGuard({ NODE_ENV: 'test' });

  assert.equal(diagnosticsAreAllowed({ NODE_ENV: 'production' }), false);
  assert.equal(
    diagnosticsAreAllowed({
      NODE_ENV: 'production',
      ALLOW_PUBLIC_DIAGNOSTICS: 'true',
    }),
    true
  );

  assert.deepEqual(
    runMiddleware(hidden, { method: 'GET', path: '/metrics' }),
    {
      body: { error: 'Not found' },
      nextCalled: false,
      statusCode: 404,
    }
  );
  assert.equal(
    runMiddleware(visible, { method: 'GET', path: '/metrics' }).nextCalled,
    true
  );
  assert.equal(
    runMiddleware(local, { method: 'GET', path: '/metrics' }).nextCalled,
    true
  );
});
