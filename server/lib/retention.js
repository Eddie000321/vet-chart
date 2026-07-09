const DEPENDENT_RECORDS_EXIST_CODE = 'DEPENDENT_RECORDS_EXIST';
const DEPENDENCY_CONFLICT_STATUS = 409;

const positiveDependencies = (counts, orderedNames) =>
  orderedNames.filter((name) => Number(counts[name] || 0) > 0);

const buildConflict = (error, dependencies) => ({
  code: DEPENDENT_RECORDS_EXIST_CODE,
  error,
  dependencies,
});

const getOwnerDeleteConflict = (counts = {}) => {
  const dependencies = positiveDependencies(counts, ['patients', 'bills']);
  if (dependencies.length === 0) return null;
  return buildConflict(
    'Cannot delete owner with existing patients or bills',
    dependencies
  );
};

const getPatientDeleteConflict = (counts = {}) => {
  const dependencies = positiveDependencies(
    counts,
    ['medicalRecords', 'appointments', 'bills']
  );
  if (dependencies.length === 0) return null;
  return buildConflict(
    'Cannot delete patient with existing medical records, appointments, or bills',
    dependencies
  );
};

const detachAppointmentFromBills = (bills, appointmentId) => {
  let detached = 0;
  for (const bill of bills) {
    if (bill.appointmentId === appointmentId) {
      bill.appointmentId = null;
      detached += 1;
    }
  }
  return detached;
};

module.exports = {
  DEPENDENT_RECORDS_EXIST_CODE,
  DEPENDENCY_CONFLICT_STATUS,
  detachAppointmentFromBills,
  getOwnerDeleteConflict,
  getPatientDeleteConflict,
};
