import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderAs } from '../../test/render-as';
import Dashboard from './Dashboard';

const dashboardMocks = vi.hoisted(() => ({
  getStats: vi.fn()
}));

vi.mock('../../services/api', () => ({
  dashboardAPI: dashboardMocks
}));

vi.mock('./WeeklyScheduleChart', () => ({
  default: () => <div>Weekly schedule</div>
}));

describe('Dashboard persisted quick actions', () => {
  beforeEach(() => {
    dashboardMocks.getStats.mockResolvedValue({
      totalPatients: 0,
      totalOwners: 0,
      todayAppointments: 0,
      recentRecords: []
    });
  });

  it('renders the saved action set on the first meaningful screen', async () => {
    localStorage.setItem(
      'quickActionsConfig:v1',
      JSON.stringify({
        patients: false,
        owners: false,
        records: false,
        appointments: false,
        members: true
      })
    );

    renderAs(['veterinarian'], <Dashboard />);

    expect(await screen.findByText('Dashboard')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /manage hospital members/i })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /add new patient/i })
    ).not.toBeInTheDocument();
  });

  it('falls back safely when persisted configuration is malformed', async () => {
    localStorage.setItem('quickActionsConfig:v1', '{not-json');

    renderAs(['veterinarian'], <Dashboard />);

    expect(await screen.findByText('Dashboard')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /add new patient/i })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /manage hospital members/i })
    ).not.toBeInTheDocument();
  });

  it('exposes dashboard stats as keyboard-accessible navigation buttons', async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();

    renderAs(['veterinarian'], <Dashboard onNavigate={onNavigate} />);

    const patientsStat = await screen.findByRole('button', {
      name: /total patients/i
    });
    await user.click(patientsStat);

    expect(onNavigate).toHaveBeenCalledWith('patients');
  });

  it('resets quick actions to the same defaults used by the dashboard', async () => {
    const user = userEvent.setup();
    localStorage.setItem(
      'quickActionsConfig:v1',
      JSON.stringify({
        patients: false,
        owners: false,
        records: false,
        appointments: false,
        members: true
      })
    );

    renderAs(['veterinarian'], <Dashboard />);

    expect(
      await screen.findByRole('button', { name: /manage hospital members/i })
    ).toBeInTheDocument();

    await user.click(screen.getByTitle('Configure Quick Actions'));
    await user.click(screen.getByRole('button', { name: /reset to default/i }));
    await user.click(screen.getByRole('button', { name: /save changes/i }));

    expect(
      screen.queryByRole('button', { name: /manage hospital members/i })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /add new patient/i })
    ).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('quickActionsConfig:v1') ?? '{}')).toMatchObject({
      patients: true,
      owners: true,
      records: true,
      appointments: true,
      members: false
    });
  });

  it('offers the medical record action only to veterinarians', async () => {
    const user = userEvent.setup();
    renderAs(['staff'], <Dashboard />);

    expect(
      await screen.findByRole('button', { name: /register owner/i })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /create medical record/i })
    ).not.toBeInTheDocument();

    await user.click(screen.getByTitle('Configure Quick Actions'));
    expect(screen.queryByText('Create Medical Record')).not.toBeInTheDocument();
    expect(screen.getByText('3 of 4 actions enabled')).toBeInTheDocument();
  });
});
