const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const migrationPath = path.join(
  __dirname,
  '..',
  'prisma',
  'migrations',
  '20260709213000_restrict_clinical_financial_deletes',
  'migration.sql'
);

const restrictedConstraints = [
  'Patient_ownerId_fkey',
  'MedicalRecord_patientId_fkey',
  'Appointment_patientId_fkey',
  'Bill_ownerId_fkey',
  'Bill_patientId_fkey',
];

test('retention migration replaces every clinical and financial cascade with restrict', () => {
  const sql = fs.readFileSync(migrationPath, 'utf8');

  for (const constraint of restrictedConstraints) {
    const clause = new RegExp(
      `ADD CONSTRAINT "${constraint}"[\\s\\S]*?ON DELETE RESTRICT ON UPDATE CASCADE;`
    );
    assert.match(sql, clause, `${constraint} must be recreated with ON DELETE RESTRICT`);
  }

  assert.doesNotMatch(sql, /ON DELETE CASCADE/i);
});
