const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { FORBIDDEN_ROLE_CODE, requireWriteAccess } = require('../lib/authorization');
const { signIn, startDemoServer } = require('./support/demo-server');

const source = fs.readFileSync(path.join(__dirname, '..', 'index.js'), 'utf8');

const decide = (policy, roles) => {
  const result = { status: 200 };
  requireWriteAccess(policy)(
    { user: { roles } },
    {
      status(code) { result.status = code; return this; },
      json(body) { result.body = body; return this; },
    },
    () => {}
  );
  return result;
};

test('each write policy accepts only its own roles', () => {
  const allowed = {
    clinicOperations: ['veterinarian', 'staff', 'admin'],
    medicalRecords: ['veterinarian'],
    permanentDeletion: ['admin'],
    diagnostics: ['admin'],
  };
  for (const [policy, roles] of Object.entries(allowed)) {
    for (const role of ['veterinarian', 'staff', 'admin', 'unknown']) {
      const { status, body } = decide(policy, [role]);
      assert.equal(status, roles.includes(role) ? 200 : 403, `${policy} for ${role}`);
      if (status === 403) assert.equal(body.code, FORBIDDEN_ROLE_CODE);
    }
    assert.equal(decide(policy, undefined).status, 403, `${policy} without roles`);
  }
});

test('an unknown policy name stops the server from starting', () => {
  assert.throws(() => requireWriteAccess('typo'), /Unknown write policy/);
});

test('every route that changes data names the roles allowed to use it', () => {
  const guards = [...source.matchAll(/const (\w+) = requireWriteAccess\(/g)].map(([, name]) => name);
  const routes = [...source.matchAll(/^app\.(post|put|patch|delete)\('([^']+)',(.*?)async/gm)];

  assert.ok(routes.length >= 17);
  for (const [, method, route, middleware] of routes) {
    if (route === '/api/auth/login') continue;
    const names = middleware.split(',').map((name) => name.trim()).filter(Boolean);
    assert.ok(names.includes('authenticateToken'), `${method} ${route} needs sign-in`);
    assert.ok(guards.includes(names.at(-1)), `${method} ${route} names no write policy`);
  }
});

test('the running API applies the roles', async (t) => {
  const server = await startDemoServer();
  t.after(() => server.stop());
  const [admin, vet, staff] = await Promise.all(
    ['admin', 'vet', 'staff'].map((name) => signIn(server.url, `${name}@vetchart.com`))
  );
  const expectForbidden = async (response) => {
    const { status, body } = await response;
    assert.equal(status, 403);
    assert.equal(body.code, FORBIDDEN_ROLE_CODE);
  };

  const ownerInput = {
    firstName: 'Avery', lastName: 'Stone', email: 'avery@example.test',
    phone: '555-0100', address: '1 Test Street',
  };
  const owner = await staff('POST', '/api/owners', ownerInput);
  assert.equal(owner.status, 201);
  const patient = await staff('POST', '/api/patients', {
    name: 'Biscuit', species: 'Dog', breed: 'Beagle', age: 4, gender: 'Male',
    weight: 24, ownerId: owner.body.id,
  });
  assert.equal(patient.status, 201);
  const recordInput = {
    patientId: patient.body.id, visitDate: '2026-01-05', symptoms: 'Limping',
    diagnosis: 'Sprain', treatment: 'Rest', veterinarian: 'Sarah Wilson',
  };
  const billInput = {
    ownerId: owner.body.id, patientId: patient.body.id, items: [],
    subtotal: 0, tax: 0, totalAmount: 0, dueDate: '2026-02-04',
  };

  await t.test('without a token nothing can be changed', async () => {
    const response = await fetch(`${server.url}/api/owners`, { method: 'POST' });
    assert.equal(response.status, 401);
  });

  await t.test('only veterinarians write medical records', async () => {
    await expectForbidden(staff('POST', '/api/records', recordInput));
    const record = await vet('POST', '/api/records', recordInput);
    assert.equal(record.status, 201);
    await expectForbidden(staff('PUT', `/api/records/${record.body.id}`, { diagnosis: 'Changed' }));
    const update = await vet('PUT', `/api/records/${record.body.id}`, { diagnosis: 'Mild sprain' });
    assert.equal(update.body.diagnosis, 'Mild sprain');
    const read = await staff('GET', `/api/records/patient/${patient.body.id}`);
    assert.deepEqual(read.body.map((item) => item.diagnosis), ['Mild sprain']);
  });

  await t.test('only administrators delete owners, patients, and bills', async () => {
    const bill = await staff('POST', '/api/bills', billInput);
    assert.equal(bill.status, 201);
    for (const user of [staff, vet]) {
      await expectForbidden(user('DELETE', `/api/bills/${bill.body.id}`));
      await expectForbidden(user('DELETE', `/api/patients/${patient.body.id}`));
      await expectForbidden(user('DELETE', `/api/owners/${owner.body.id}`));
    }
    assert.equal((await admin('DELETE', `/api/bills/${bill.body.id}`)).status, 200);
    const other = await staff('POST', '/api/owners', { ...ownerInput, email: 'other@example.test' });
    assert.equal((await admin('DELETE', `/api/owners/${other.body.id}`)).status, 200);
  });

  await t.test('a deleted bill\'s number is not used again', async () => {
    const create = async () => (await staff('POST', '/api/bills', billInput)).body;
    const [first, second] = [await create(), await create()];
    assert.equal((await admin('DELETE', `/api/bills/${first.id}`)).status, 200);
    const third = await create();
    assert.equal(new Set([first, second, third].map((bill) => bill.billNumber)).size, 3);
  });
});
