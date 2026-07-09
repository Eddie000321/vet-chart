import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import ClinicDashboard from './ClinicDashboard';

describe('ClinicDashboard evidence boundary', () => {
  it('labels portfolio analytics as deterministic fictional sample data', async () => {
    render(<ClinicDashboard />);

    expect(await screen.findByText('Sample analytics')).toBeInTheDocument();
    expect(
      screen.getByText(/deterministic fictional values for portfolio demonstration/i)
    ).toBeInTheDocument();
  });
});
