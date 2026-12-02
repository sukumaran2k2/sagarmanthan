/* global describe, it, expect, jest, beforeEach */
import { fireEvent, render, screen } from '@testing-library/react';
import Tabs from '../../Tabs';
import { ROUTE_MAP, getTabFromSlug } from '../../../layouts/MainLayout';
import { setAccessToken, clearAccessToken } from '../../../utils/tabSession';

jest.mock('../../../assets/sagarmanthan_logo.png', () => 'logo.png');
jest.mock('../../../api', () => ({
  axiosInstance: { get: jest.fn(() => Promise.resolve({ data: [] })) },
}));
jest.mock('../../Header', () => () => null);
jest.mock('../../Footer', () => () => null);
jest.mock('../../Toast', () => () => null);
jest.mock('../../NetworkCheckView', () => () => null);
jest.mock('../../RestrictedAccess', () => () => null);

const tokenFor = (claims) => `h.${btoa(JSON.stringify(claims))}.s`;

describe('Tabs: Data Entry Dashboard tab', () => {
  beforeEach(() => clearAccessToken());

  it('shows Data Entry Dashboard tab in the nav bar for portal users and opens it on click', () => {
    setAccessToken(tokenFor({
      userId: 10,
      roleId: 6,
      roleCode: 'ORG_USER',
      dataScopeCode: 'ORGANISATION',
      organisationId: 1,
      allowedModuleCodes: ['PROJECTS'],
      modulePermissions: [{ moduleCode: 'PROJECTS', read: true, create: false, update: false, delete: false }],
    }));

    const setActiveTab = jest.fn();
    render(<Tabs activeTab="Data Entry Dashboard" setActiveTab={setActiveTab} />);

    const tabButton = screen.getByRole('button', { name: 'Data Entry Dashboard' });
    expect(tabButton).toHaveAttribute('aria-current', 'page');

    fireEvent.click(tabButton);
    expect(setActiveTab).toHaveBeenCalledWith('Data Entry Dashboard');
  });

  it('hides Data Entry Dashboard tab for superadmin users', () => {
    setAccessToken(tokenFor({
      userId: 1,
      roleId: 1,
      roleCode: 'SUPERADMIN',
      roleName: 'Super Admin',
    }));

    render(<Tabs activeTab="landing" setActiveTab={jest.fn()} />);
    expect(screen.queryByRole('button', { name: 'Data Entry Dashboard' })).not.toBeInTheDocument();
  });

  it('maps the Data Entry Dashboard tab to /data-entry-dashboard', () => {
    expect(ROUTE_MAP['Data Entry Dashboard']).toBe('data-entry-dashboard');
    expect(getTabFromSlug('data-entry-dashboard')).toBe('Data Entry Dashboard');
  });
});
