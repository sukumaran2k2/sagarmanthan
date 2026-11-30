/* global jest, describe, it, expect */
import { render, screen, fireEvent, within } from '@testing-library/react';
import ContactUs from '../Contact';

jest.mock('lucide-react', () => new Proxy({}, { get: (_t, name) => (name === '__esModule' ? true : () => null) }));

// The 30 modules of the handover plan; National Monetization Pipeline has no nodal officer yet.
const PLAN = [
  'Consultant Appointment', 'Young Professionals', 'KPI – IMU', 'KPI – CSL', 'KPI – SCI', 'KPI – DGLL',
  'VIP References', 'Cabinet Notes – MoPSW', 'Cabinet Notes – Other Ministries', 'Audit Paras',
  'Media Outreach', 'Parliamentary Issues', 'GeM Procurement', 'Capex', 'Bills & Pre-Constitution Acts',
  'Acts & Rules', 'GMIS MoU', 'Projects', 'CSR Projects', 'MIV 2030', 'HR', 'KPI – Major Ports',
  'Attendance', 'E-Office', 'OVOD', 'Court Cases', 'KPI – DGS', 'Foreign Visits', 'Form Builder',
];

const cards = () => screen.getAllByText('Modules').map((label) => label.closest('div.flex-col'));
const modulesOf = (card) => within(card).getAllByText((_, el) => el.tagName === 'SPAN' && el.className.includes('rounded-lg')).map((el) => el.textContent);

describe('Contact Us', () => {
  it('lists 13 nodal officers covering each handover module exactly once', () => {
    render(<ContactUs />);
    expect(cards()).toHaveLength(13);
    const shown = cards().flatMap(modulesOf);
    expect([...shown].sort()).toEqual([...PLAN].sort());
  });

  it('keeps each module under its 2.0 officer', () => {
    render(<ContactUs />);
    const byEmail = Object.fromEntries(cards().map((c) => [within(c).getByRole('link', { name: /@/ }).textContent, modulesOf(c)]));
    expect(byEmail['usports-psw@gov.in']).toEqual(['Projects', 'KPI – Major Ports', 'Form Builder', 'CSR Projects']);
    expect(byEmail['ddports-psw@gov.in']).toEqual(['MIV 2030', 'GMIS MoU']);
    expect(byEmail['uscoord1-psw@gov.in']).toEqual(['GeM Procurement', 'Cabinet Notes – MoPSW', 'Cabinet Notes – Other Ministries', 'VIP References', 'Audit Paras', 'OVOD']);
    expect(byEmail['us.admn-ship@gov.in']).toHaveLength(8);
    expect(byEmail['psw-usiw2@gov.in']).toBeUndefined(); // IWT officer: no handover module
  });

  it('module filter offers the 29 modules and shows only the owning officer', () => {
    render(<ContactUs />);
    fireEvent.click(screen.getByText('Filters'));
    const select = screen.getByRole('combobox');
    expect(within(select).getAllByRole('option')).toHaveLength(30); // "All Modules" + 29
    fireEvent.change(select, { target: { value: 'OVOD' } });
    expect(cards()).toHaveLength(1);
    expect(screen.getByText('uscoord1-psw@gov.in')).toBeInTheDocument();
  });
});
