/* global jest, describe, it, expect, beforeEach */
import { render, screen, fireEvent, act } from '@testing-library/react';
import * as am5exporting from '@amcharts/amcharts5/plugins/exporting';
import ChartExportMenu from '../../ChartExportMenu';

jest.mock('lucide-react', () => new Proxy({}, { get: (_t, name) => (name === '__esModule' ? true : () => null) }));
jest.mock('@amcharts/amcharts5/plugins/exporting', () => ({
  Exporting: { new: jest.fn((root) => ({ root, download: jest.fn(() => Promise.resolve()) })) },
}));

const fakeRoot = () => ({ isDisposed: () => false });
const downloadPng = async () => {
  fireEvent.click(screen.getByTitle('Chart options'));
  await act(async () => { fireEvent.click(screen.getByText('Download as PNG')); });
};

describe('ChartExportMenu', () => {
  beforeEach(() => am5exporting.Exporting.new.mockClear());

  it('exports the redrawn chart after a tab switch, not the first one', async () => {
    const first = fakeRoot();
    const { rerender } = render(<ChartExportMenu chartRoot={first} fileName="theme_count" />);
    await downloadPng();
    const firstExporter = am5exporting.Exporting.new.mock.results[0].value;
    expect(firstExporter.download).toHaveBeenCalledWith('png', { filePrefix: 'theme_count' });

    // Initiatives -> Cost: the chart is drawn again on a new root
    const second = fakeRoot();
    rerender(<ChartExportMenu chartRoot={second} fileName="theme_value" />);
    await downloadPng();
    expect(am5exporting.Exporting.new).toHaveBeenCalledTimes(2);
    expect(am5exporting.Exporting.new.mock.calls[1][0]).toBe(second);
    const secondExporter = am5exporting.Exporting.new.mock.results[1].value;
    expect(secondExporter.download).toHaveBeenCalledWith('png', { filePrefix: 'theme_value' });
    expect(firstExporter.download).toHaveBeenCalledTimes(1);
  });

  it('reuses the exporter while the chart stays the same', async () => {
    const root = fakeRoot();
    render(<ChartExportMenu chartRoot={root} fileName="c" />);
    await downloadPng();
    await downloadPng();
    expect(am5exporting.Exporting.new).toHaveBeenCalledTimes(1);
  });
});
