const BILL_WRITABLE_FIELDS = Object.freeze([
  'ownerId',
  'patientId',
  'appointmentId',
  'medicalRecordIds',
  'items',
  'subtotal',
  'tax',
  'totalAmount',
  'status',
  'billDate',
  'dueDate',
  'notes',
]);

const MEDICAL_RECORD_WRITABLE_FIELDS = Object.freeze([
  'patientId',
  'visitDate',
  'recordType',
  'symptoms',
  'diagnosis',
  'treatment',
  'notes',
  'veterinarian',
]);

const PATIENT_CREATE_FIELDS = Object.freeze([
  'name',
  'species',
  'breed',
  'age',
  'gender',
  'weight',
  'weightUnit',
  'ownerId',
  'status',
  'assignedDoctor',
  'handlingDifficulty',
]);

const hasOwn = (value, key) =>
  value !== null && typeof value === 'object' && Object.hasOwn(value, key);

const toDate = (value, field) => {
  if (value === undefined || value === null || value === '') {
    throw new TypeError(`${field} must be a valid date`);
  }
  const isDateOnly = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  const normalizedValue = isDateOnly ? `${value}T12:00:00.000Z` : value;
  const date = normalizedValue instanceof Date
    ? new Date(normalizedValue.getTime())
    : new Date(normalizedValue);
  if (
    Number.isNaN(date.getTime()) ||
    (isDateOnly && date.toISOString().slice(0, 10) !== value)
  ) {
    throw new TypeError(`${field} must be a valid date`);
  }
  return date;
};

const mapPatientCreateInput = (input = {}) => {
  const data = pickDefined(input, PATIENT_CREATE_FIELDS);
  data.weightUnit = input.weightUnit || 'lbs';
  data.status = input.status || 'active';
  data.assignedDoctor = input.assignedDoctor || null;
  data.handlingDifficulty = input.handlingDifficulty || null;
  return data;
};

const pickDefined = (input, fields) => {
  const result = {};
  for (const field of fields) {
    if (hasOwn(input, field) && input[field] !== undefined) {
      result[field] = input[field];
    }
  }
  return result;
};

const normalizeOptionalRelationId = (value) =>
  value === undefined ? undefined : value || null;

const copyArrayField = (input, field, defaultValue) => {
  if (!hasOwn(input, field)) return defaultValue;
  if (!Array.isArray(input[field])) {
    throw new TypeError(`${field} must be an array`);
  }
  return [...input[field]];
};

const mapMedicalRecordCreateInput = (input = {}) => {
  const data = pickDefined(input, MEDICAL_RECORD_WRITABLE_FIELDS);
  data.recordType = input.recordType || 'treatment';
  if (hasOwn(input, 'visitDate')) data.visitDate = toDate(input.visitDate, 'visitDate');
  if (hasOwn(input, 'notes')) data.notes = input.notes || null;
  return data;
};

const mapMedicalRecordUpdateInput = (input = {}) => {
  const data = pickDefined(input, MEDICAL_RECORD_WRITABLE_FIELDS);
  if (hasOwn(input, 'visitDate')) data.visitDate = toDate(input.visitDate, 'visitDate');
  if (hasOwn(input, 'notes')) data.notes = input.notes || null;
  return data;
};

const mapBillCreateInput = (input = {}, now = new Date()) => {
  const timestamp = toDate(now, 'now');
  const data = pickDefined(input, BILL_WRITABLE_FIELDS);

  data.appointmentId = normalizeOptionalRelationId(input.appointmentId);
  data.medicalRecordIds = copyArrayField(input, 'medicalRecordIds', []);
  data.items = copyArrayField(input, 'items', []);
  data.status = input.status || 'draft';
  data.billDate = hasOwn(input, 'billDate') && input.billDate
    ? toDate(input.billDate, 'billDate')
    : timestamp;
  data.dueDate = toDate(input.dueDate, 'dueDate');
  data.notes = input.notes || null;

  return data;
};

const mapBillUpdateInput = (input = {}) => {
  const data = pickDefined(input, BILL_WRITABLE_FIELDS);

  if (hasOwn(input, 'appointmentId')) {
    data.appointmentId = normalizeOptionalRelationId(input.appointmentId);
  }
  if (hasOwn(input, 'medicalRecordIds')) {
    data.medicalRecordIds = copyArrayField(input, 'medicalRecordIds');
  }
  if (hasOwn(input, 'items')) {
    data.items = copyArrayField(input, 'items');
  }
  if (hasOwn(input, 'billDate')) data.billDate = toDate(input.billDate, 'billDate');
  if (hasOwn(input, 'dueDate')) data.dueDate = toDate(input.dueDate, 'dueDate');
  if (hasOwn(input, 'notes')) data.notes = input.notes || null;

  return data;
};

module.exports = {
  BILL_WRITABLE_FIELDS,
  MEDICAL_RECORD_WRITABLE_FIELDS,
  PATIENT_CREATE_FIELDS,
  mapBillCreateInput,
  mapBillUpdateInput,
  mapMedicalRecordCreateInput,
  mapMedicalRecordUpdateInput,
  mapPatientCreateInput,
  toDate,
};
