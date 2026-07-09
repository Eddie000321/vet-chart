import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AuthContextType, User } from '../../types';
import { AuthContext } from '../../contexts/auth-context';
import Sidebar from './Sidebar';

const makeUser = (roles: User['roles']): User => ({
  id: 'user-1',
  username: 'team@example.test',
  email: 'team@example.test',
  roles,
  firstName: 'Casey',
  lastName: 'Ng',
  createdAt: '2026-01-01T00:00:00.000Z'
});

const renderSidebar = (roles: User['roles']) => {
  const value: AuthContextType = {
    user: makeUser(roles),
    login: vi.fn(),
    logout: vi.fn(),
    isLoading: false
  };

  return render(
    <AuthContext.Provider value={value}>
      <Sidebar activeTab="dashboard" onTabChange={vi.fn()} />
    </AuthContext.Provider>
  );
};

describe('Sidebar role-derived navigation', () => {
  it('shows clinic analytics only to users with the admin role', () => {
    const staffView = renderSidebar(['staff']);
    expect(
      screen.queryByRole('button', { name: /clinic analytics/i })
    ).not.toBeInTheDocument();
    staffView.unmount();

    renderSidebar(['veterinarian', 'admin']);
    expect(
      screen.getByRole('button', { name: /clinic analytics/i })
    ).toBeInTheDocument();
  });
});
