const READ_ONLY_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const PUBLIC_DEMO_READ_ONLY_CODE = 'PUBLIC_DEMO_READ_ONLY';

const isExplicitTrue = (value) =>
  String(value || '').trim().toLowerCase() === 'true';

const normalizedNodeEnvironment = (env = process.env) =>
  String(env.NODE_ENV || '').trim().toLowerCase();

const diagnosticsAreAllowed = (env = process.env) =>
  normalizedNodeEnvironment(env) !== 'production' ||
  isExplicitTrue(env.ALLOW_PUBLIC_DIAGNOSTICS);

const requestPath = (req) => {
  const rawPath = req.path || req.originalUrl || req.url || '';
  return String(rawPath).split('?')[0];
};

const isSessionBootstrapRequest = (req) =>
  String(req.method || '').toUpperCase() === 'POST' &&
  requestPath(req) === '/api/auth/login';

const createPublicMutationGuard = (env = process.env) => {
  const isProduction = normalizedNodeEnvironment(env) === 'production';
  const mutationsAllowed = !isProduction || isExplicitTrue(env.ALLOW_PUBLIC_MUTATIONS);

  return (req, res, next) => {
    const method = String(req.method || '').toUpperCase();
    if (mutationsAllowed || READ_ONLY_METHODS.has(method) || isSessionBootstrapRequest(req)) {
      return next();
    }

    return res.status(403).json({
      code: PUBLIC_DEMO_READ_ONLY_CODE,
      error: 'Public demo is read-only',
    });
  };
};

const createDiagnosticsGuard = (env = process.env) => {
  const diagnosticsAllowed = diagnosticsAreAllowed(env);

  return (_req, res, next) => {
    if (diagnosticsAllowed) return next();
    return res.status(404).json({ error: 'Not found' });
  };
};

module.exports = {
  PUBLIC_DEMO_READ_ONLY_CODE,
  createDiagnosticsGuard,
  createPublicMutationGuard,
  diagnosticsAreAllowed,
  isExplicitTrue,
  isSessionBootstrapRequest,
  normalizedNodeEnvironment,
};
