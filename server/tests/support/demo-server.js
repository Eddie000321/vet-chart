const { spawn } = require('node:child_process');
const path = require('node:path');

// Starts the real server with its in-memory demo data on a free port.
const startDemoServer = () => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, ['index.js'], {
    cwd: path.join(__dirname, '..', '..'),
    env: {
      ...process.env,
      PORT: '0',
      NODE_ENV: 'test',
      PERSIST: 'memory',
      JWT_SECRET: 'test-only-secret',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  const collect = (chunk) => {
    output += chunk;
    const port = output.match(/running on port (\d+)/)?.[1];
    if (port) {
      resolve({
        url: `http://127.0.0.1:${port}`,
        stop: () => new Promise((done) => {
          child.once('exit', done);
          child.kill();
        }),
      });
    }
  };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);
  child.once('error', reject);
  child.once('exit', (code) => reject(new Error(`Server exited with ${code}: ${output}`)));
});

const signIn = async (url, username) => {
  const response = await fetch(`${url}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password: 'password' }),
  });
  if (!response.ok) throw new Error(`Sign-in failed for ${username}: ${response.status}`);
  const { token } = await response.json();

  return async (method, route, body) => {
    const result = await fetch(`${url}${route}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: result.status, body: await result.json() };
  };
};

module.exports = { signIn, startDemoServer };
