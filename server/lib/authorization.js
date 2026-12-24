const FORBIDDEN_ROLE_CODE = 'FORBIDDEN_ROLE';

// Who may change what. Every signed-in user may read.
// src/utils/permissions.ts hides the matching buttons, but this file decides.
const WRITE_POLICIES = Object.freeze({
  clinicOperations: {
    roles: ['veterinarian', 'staff', 'admin'],
    error: 'Your account has no clinic role',
  },
  medicalRecords: {
    roles: ['veterinarian'],
    error: 'Only veterinarians can add or change medical records',
  },
  permanentDeletion: {
    roles: ['admin'],
    error: 'Only administrators can delete owners, patients, or bills',
  },
  diagnostics: {
    roles: ['admin'],
    error: 'Only administrators can run the database write probe',
  },
});

const requireWriteAccess = (policyName) => {
  const policy = WRITE_POLICIES[policyName];
  if (!policy) throw new Error(`Unknown write policy: ${policyName}`);

  return (req, res, next) => {
    const roles = Array.isArray(req.user?.roles) ? req.user.roles : [];
    if (roles.some((role) => policy.roles.includes(role))) return next();
    return res.status(403).json({ code: FORBIDDEN_ROLE_CODE, error: policy.error });
  };
};

module.exports = {
  FORBIDDEN_ROLE_CODE,
  WRITE_POLICIES,
  requireWriteAccess,
};
