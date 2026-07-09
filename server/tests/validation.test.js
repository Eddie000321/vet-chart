const test = require('node:test');
const assert = require('node:assert/strict');

const {
  APPOINTMENT_STATUSES,
  BILL_STATUSES,
  PATIENT_STATUSES,
  validateAppointmentStatus,
  validateBillStatus,
  validatePatientStatus,
} = require('../lib/validation');

test('appointment status validation accepts only supported workflow states', () => {
  APPOINTMENT_STATUSES.forEach((status) => {
    assert.equal(validateAppointmentStatus(status), null);
  });

  assert.deepEqual(validateAppointmentStatus('archived'), {
    field: 'status',
    message: 'status must be one of: scheduled, completed, cancelled, no-show',
    allowed: APPOINTMENT_STATUSES,
    value: 'archived',
  });
});

test('bill status validation accepts only billing lifecycle states', () => {
  BILL_STATUSES.forEach((status) => {
    assert.equal(validateBillStatus(status), null);
  });

  const result = validateBillStatus('refunded');
  assert.equal(result.field, 'status');
  assert.equal(result.value, 'refunded');
  assert.deepEqual(result.allowed, BILL_STATUSES);
});

test('patient status validation keeps patient records in known states', () => {
  PATIENT_STATUSES.forEach((status) => {
    assert.equal(validatePatientStatus(status), null);
  });

  assert.equal(validatePatientStatus(undefined), null);
  assert.equal(validatePatientStatus(null), null);
  assert.equal(validatePatientStatus(''), null);
  assert.equal(validatePatientStatus('pending').field, 'status');
});
