const test = require('node:test');
const assert = require('node:assert/strict');

const {
  DEPENDENCY_CONFLICT_STATUS,
  detachAppointmentFromBills,
  getOwnerDeleteConflict,
  getPatientDeleteConflict,
} = require('../lib/retention');

test('owner deletion conflicts with either retained patients or bills', () => {
  assert.equal(DEPENDENCY_CONFLICT_STATUS, 409);
  assert.deepEqual(
    getOwnerDeleteConflict({ patients: 0, bills: 2 }),
    {
      code: 'DEPENDENT_RECORDS_EXIST',
      error: 'Cannot delete owner with existing patients or bills',
      dependencies: ['bills'],
    }
  );
  assert.deepEqual(
    getOwnerDeleteConflict({ patients: 1, bills: 2 }).dependencies,
    ['patients', 'bills']
  );
  assert.equal(getOwnerDeleteConflict({ patients: 0, bills: 0 }), null);
});

test('patient deletion conflicts with every retained clinical or financial dependency', () => {
  assert.equal(DEPENDENCY_CONFLICT_STATUS, 409);
  assert.deepEqual(
    getPatientDeleteConflict({
      medicalRecords: 1,
      appointments: 2,
      bills: 3,
    }),
    {
      code: 'DEPENDENT_RECORDS_EXIST',
      error: 'Cannot delete patient with existing medical records, appointments, or bills',
      dependencies: ['medicalRecords', 'appointments', 'bills'],
    }
  );
  assert.equal(
    getPatientDeleteConflict({
      medicalRecords: 0,
      appointments: 0,
      bills: 0,
    }),
    null
  );
});

test('in-memory appointment deletion mirrors Prisma SetNull behavior for bills', () => {
  const bills = [
    { id: 'bill-1', appointmentId: 'appointment-1' },
    { id: 'bill-2', appointmentId: 'appointment-2' },
    { id: 'bill-3', appointmentId: 'appointment-1' },
  ];

  assert.equal(detachAppointmentFromBills(bills, 'appointment-1'), 2);
  assert.deepEqual(
    bills.map((bill) => bill.appointmentId),
    [null, 'appointment-2', null]
  );
});
