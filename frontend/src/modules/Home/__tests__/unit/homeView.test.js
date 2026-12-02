/* global describe, it, expect, jest, beforeEach */
import { render, screen } from '@testing-library/react';
import HomeView from '../../HomeView';
import { isSuperAdmin } from '../../../../utils/authSession';

jest.mock('../../../../utils/authSession', () => ({
  isSuperAdmin: jest.fn(() => false),
}));
jest.mock('../../../Landing/Landing', () => () => <div data-testid="landing-view" />);
jest.mock('../../components/HomeDashboard', () => () => <div data-testid="home-dashboard" />);

describe('HomeView', () => {
  beforeEach(() => {
    isSuperAdmin.mockReturnValue(false);
  });

  it('renders HomeDashboard directly as the home page with no internal tabs', () => {
    render(<HomeView onNavigate={jest.fn()} />);

    expect(screen.getByTestId('home-dashboard')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Dashboard' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Data Entry Dashboard' })).not.toBeInTheDocument();
  });

  it('keeps LandingView for Super Admin', () => {
    isSuperAdmin.mockReturnValue(true);
    render(<HomeView onNavigate={jest.fn()} />);

    expect(screen.getByTestId('landing-view')).toBeInTheDocument();
    expect(screen.queryByTestId('home-dashboard')).not.toBeInTheDocument();
  });
});
