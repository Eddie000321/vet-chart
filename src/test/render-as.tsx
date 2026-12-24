import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { vi } from 'vitest';
import { AuthContext } from '../contexts/auth-context';
import type { User } from '../types';

export const makeUser = (roles: User['roles']): User => ({
  id: 'user-1',
  username: 'team@example.test',
  email: 'team@example.test',
  roles,
  firstName: 'Casey',
  lastName: 'Ng',
  createdAt: '2026-01-01T00:00:00.000Z'
});

export const renderAs = (roles: User['roles'], ui: ReactElement) =>
  render(
    <AuthContext.Provider
      value={{
        user: makeUser(roles),
        login: vi.fn(),
        logout: vi.fn(),
        isLoading: false
      }}
    >
      {ui}
    </AuthContext.Provider>
  );
