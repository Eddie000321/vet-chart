import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import EarningsChart from './EarningsChart';

describe('EarningsChart sample analytics', () => {
  it('renders deterministic weekly values across rerenders', () => {
    const view = render(<EarningsChart selectedPeriod="week" />);

    expect(screen.getByText('$12,450')).toBeInTheDocument();
    expect(screen.getByText('$1,820')).toBeInTheDocument();

    view.rerender(<EarningsChart selectedPeriod="month" />);
    expect(screen.getByText('$48,200')).toBeInTheDocument();

    view.rerender(<EarningsChart selectedPeriod="year" />);
    expect(screen.getByText('$578,400')).toBeInTheDocument();

    view.rerender(<EarningsChart selectedPeriod="week" />);
    expect(screen.getByText('$12,450')).toBeInTheDocument();
    expect(screen.getByText('$1,820')).toBeInTheDocument();
  });
});
