const APPOINTMENT_STATUSES = Object.freeze(['scheduled', 'completed', 'cancelled', 'no-show']);
const BILL_STATUSES = Object.freeze(['draft', 'sent', 'paid', 'overdue', 'cancelled']);
const PATIENT_STATUSES = Object.freeze(['active', 'inactive']);

const requireOneOf = (field, value, allowed) => {
  if (value === undefined || value === null || value === '') {
    return null;
  }

  if (!allowed.includes(value)) {
    return {
      field,
      message: `${field} must be one of: ${allowed.join(', ')}`,
      allowed,
      value,
    };
  }

  return null;
};

const validateAppointmentStatus = (status) =>
  requireOneOf('status', status, APPOINTMENT_STATUSES);

const validateBillStatus = (status) =>
  requireOneOf('status', status, BILL_STATUSES);

const validatePatientStatus = (status) =>
  requireOneOf('status', status, PATIENT_STATUSES);

module.exports = {
  APPOINTMENT_STATUSES,
  BILL_STATUSES,
  PATIENT_STATUSES,
  requireOneOf,
  validateAppointmentStatus,
  validateBillStatus,
  validatePatientStatus,
};
