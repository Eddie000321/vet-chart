const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  createBillNumberCounter,
  formatBillNumber,
  nextStoredBillNumber,
} = require('../lib/bill-numbers');

test('bill numbers keep six digits and grow past them', () => {
  assert.equal(formatBillNumber(7), 'BILL-000007');
  assert.equal(formatBillNumber(1234567n), 'BILL-1234567');
});

test('the in-memory counter never repeats a number', () => {
  const next = createBillNumberCounter();
  assert.deepEqual([next(), next(), next()], ['BILL-000001', 'BILL-000002', 'BILL-000003']);
});

test('the PostgreSQL mode takes its number from the sequence', async () => {
  let query = '';
  const prisma = { $queryRaw: async (parts) => { query = parts.join('?'); return [{ value: 42n }]; } };
  assert.equal(await nextStoredBillNumber(prisma), 'BILL-000042');
  assert.match(query, /nextval\('bill_number_seq'\)/);
});

test('the migration creates the sequence and continues after existing bills', () => {
  const sql = fs.readFileSync(path.join(
    __dirname, '..', 'prisma', 'migrations', '20261224120000_add_bill_number_sequence', 'migration.sql'
  ), 'utf8');
  assert.match(sql, /CREATE SEQUENCE IF NOT EXISTS "public"\."bill_number_seq"/);
  assert.match(sql, /setval\([\s\S]*MAX\(SUBSTRING\("billNumber"/);
});
