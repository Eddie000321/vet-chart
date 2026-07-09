const test = require('node:test');
const assert = require('node:assert/strict');

const {
  mapBillCreateInput,
  mapBillUpdateInput,
  mapMedicalRecordCreateInput,
  mapMedicalRecordUpdateInput,
  mapPatientCreateInput,
  toDate,
} = require('../lib/dto');

test('patient create mapping honors a valid requested status and defaults when omitted', () => {
  const inactive = mapPatientCreateInput({
    name: 'Mochi',
    status: 'inactive',
    weightUnit: 'kg',
    createdAt: 'client-created',
  });
  const defaulted = mapPatientCreateInput({ name: 'Mochi' });

  assert.equal(inactive.status, 'inactive');
  assert.equal(inactive.weightUnit, 'kg');
  assert.equal(Object.hasOwn(inactive, 'createdAt'), false);
  assert.equal(defaulted.status, 'active');
  assert.equal(defaulted.weightUnit, 'lbs');
});

test('date-only values stay on the requested Toronto calendar day', () => {
  const previousTimezone = process.env.TZ;
  process.env.TZ = 'America/Toronto';

  try {
    const date = toDate('2026-07-09', 'appointmentDate');
    assert.equal(date.toISOString(), '2026-07-09T12:00:00.000Z');
    assert.equal(date.getFullYear(), 2026);
    assert.equal(date.getMonth(), 6);
    assert.equal(date.getDate(), 9);
  } finally {
    if (previousTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = previousTimezone;
  }
});

test('medical record create mapping preserves recordType and drops unknown fields', () => {
  const data = mapMedicalRecordCreateInput({
    patientId: 'patient-1',
    visitDate: '2026-07-09',
    recordType: 'vaccine',
    symptoms: 'none',
    diagnosis: 'healthy',
    treatment: 'booster',
    notes: '',
    veterinarian: 'Dr. Lee',
    createdAt: 'attacker-controlled',
  });

  assert.equal(data.recordType, 'vaccine');
  assert.equal(data.visitDate.toISOString(), '2026-07-09T12:00:00.000Z');
  assert.equal(data.notes, null);
  assert.equal(Object.hasOwn(data, 'createdAt'), false);
});

test('medical record mapping defaults creates and preserves omitted update fields', () => {
  const createData = mapMedicalRecordCreateInput({
    patientId: 'patient-1',
    visitDate: '2026-07-09T14:00:00.000Z',
  });
  const updateData = mapMedicalRecordUpdateInput({ diagnosis: 'updated' });

  assert.equal(createData.recordType, 'treatment');
  assert.deepEqual(updateData, { diagnosis: 'updated' });
  assert.equal(Object.hasOwn(updateData, 'recordType'), false);
});

test('bill create mapping supplies deterministic dates and excludes client-only fields', () => {
  const now = new Date('2026-07-09T12:34:56.000Z');
  const data = mapBillCreateInput({
    ownerId: 'owner-1',
    patientId: 'patient-1',
    appointmentId: '',
    dueDate: '2026-08-08',
    subtotal: 100,
    tax: 8,
    totalAmount: 108,
    taxRate: 0.08,
    billNumber: 'client-number',
    createdAt: 'client-created',
  }, now);

  assert.equal(data.appointmentId, null);
  assert.equal(data.status, 'draft');
  assert.equal(data.billDate.toISOString(), now.toISOString());
  assert.equal(data.dueDate.toISOString(), '2026-08-08T12:00:00.000Z');
  assert.deepEqual(data.medicalRecordIds, []);
  assert.deepEqual(data.items, []);
  assert.equal(Object.hasOwn(data, 'taxRate'), false);
  assert.equal(Object.hasOwn(data, 'billNumber'), false);
  assert.equal(Object.hasOwn(data, 'createdAt'), false);
});

test('bill update mapping whitelists Prisma fields and normalizes both dates', () => {
  const data = mapBillUpdateInput({
    billDate: '2026-07-09',
    dueDate: '2026-08-08T15:30:00.000Z',
    status: 'sent',
    taxRate: 0.13,
    owner: { id: 'owner-1' },
    updatedAt: 'client-updated',
  });

  assert.deepEqual(Object.keys(data).sort(), ['billDate', 'dueDate', 'status']);
  assert.equal(data.billDate.toISOString(), '2026-07-09T12:00:00.000Z');
  assert.equal(data.dueDate.toISOString(), '2026-08-08T15:30:00.000Z');
});

test('bill create and update reject non-array relation and item payloads', () => {
  assert.throws(
    () => mapBillCreateInput({
      ownerId: 'owner-1',
      patientId: 'patient-1',
      dueDate: '2026-08-08',
      medicalRecordIds: 'record-1',
    }),
    /medicalRecordIds must be an array/
  );
  assert.throws(
    () => mapBillUpdateInput({ medicalRecordIds: 'record-1' }),
    /medicalRecordIds must be an array/
  );
  assert.throws(
    () => mapBillUpdateInput({ items: { description: 'Exam' } }),
    /items must be an array/
  );
});

test('date mapping rejects malformed values before they reach Prisma', () => {
  assert.throws(
    () => mapBillUpdateInput({ dueDate: 'not-a-date' }),
    /dueDate must be a valid date/
  );
  assert.throws(
    () => mapBillUpdateInput({ dueDate: '2026-02-31' }),
    /dueDate must be a valid date/
  );
  assert.throws(
    () => mapBillUpdateInput({ dueDate: null }),
    /dueDate must be a valid date/
  );
});
