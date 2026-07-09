const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const rootPackage = JSON.parse(
  fs.readFileSync(path.join(root, 'package.json'), 'utf8')
);
const procfile = fs.readFileSync(path.join(root, 'Procfile'), 'utf8').trim();

test('root process contract installs and starts the server package explicitly', () => {
  assert.equal(procfile, 'web: npm start');
  assert.equal(rootPackage.scripts.start, 'npm --prefix server start');
  assert.equal(
    rootPackage.scripts['heroku-postbuild'],
    'npm ci --prefix server --include=dev && npm --prefix server run prisma:generate'
  );
});
