import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '../types';
import { AuthProvider } from './AuthContext';
import { useAuth } from './auth-context';

const authMocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  login: vi.fn()
}));

vi.mock('../services/api', () => ({
  authAPI: authMocks
}));

const TEST_USER: User = {
  id: 'user-1',
  username: 'doctor@example.test',
  email: 'doctor@example.test',
  roles: ['veterinarian'],
  firstName: 'Casey',
  lastName: 'Ng',
  createdAt: '2026-01-01T00:00:00.000Z'
};

const AuthProbe = () => {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return <p>Recovering session</p>;
  }

  return <p>{user ? `Signed in as ${user.email}` : 'Signed out'}</p>;
};

const renderProvider = () =>
  render(
    <AuthProvider>
      <AuthProbe />
    </AuthProvider>
  );

describe('AuthProvider session recovery', () => {
  beforeEach(() => {
    authMocks.getCurrentUser.mockReset();
    authMocks.login.mockReset();
  });

  it('does not call the session API when no token exists', async () => {
    renderProvider();

    expect(await screen.findByText('Signed out')).toBeInTheDocument();
    expect(authMocks.getCurrentUser).not.toHaveBeenCalled();
  });

  it('keeps the loading state until a stored session is verified', async () => {
    localStorage.setItem('token', 'valid-token');
    let resolveCurrentUser!: (user: User) => void;
    authMocks.getCurrentUser.mockReturnValue(
      new Promise<User>((resolve) => {
        resolveCurrentUser = resolve;
      })
    );

    renderProvider();

    expect(screen.getByText('Recovering session')).toBeInTheDocument();
    expect(screen.queryByText('Signed out')).not.toBeInTheDocument();

    await act(async () => {
      resolveCurrentUser(TEST_USER);
    });

    expect(
      await screen.findByText('Signed in as doctor@example.test')
    ).toBeInTheDocument();
    expect(localStorage.getItem('token')).toBe('valid-token');
  });

  it('clears an expired token and recovers to signed out', async () => {
    localStorage.setItem('token', 'expired-token');
    authMocks.getCurrentUser.mockRejectedValue(new Error('Session expired'));

    renderProvider();

    expect(screen.getByText('Recovering session')).toBeInTheDocument();
    expect(await screen.findByText('Signed out')).toBeInTheDocument();
    expect(localStorage.getItem('token')).toBeNull();
  });
});
