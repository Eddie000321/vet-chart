import type { User } from '../types';

type Role = User['roles'][number];

const hasRole = (user: User | null, role: Role): boolean =>
  user?.roles?.includes(role) ?? false;

// These only hide buttons. server/lib/authorization.js refuses the request itself.
export const canChangeMedicalRecords = (user: User | null): boolean =>
  hasRole(user, 'veterinarian');

export const canDeletePermanently = (user: User | null): boolean =>
  hasRole(user, 'admin');
