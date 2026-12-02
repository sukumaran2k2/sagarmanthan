/* global describe, it, expect */
import { lakhToCrore, croreToLakh, formatCrore, formatLakh, lakhInput, lakhAmount, croreInput } from '../../utils/amounts';

describe('CSR amounts (stored in lakh, shown in crore)', () => {
  it('converts both ways without float noise', () => {
    expect(lakhToCrore(4013)).toBe(40.13);
    expect(croreToLakh('40.13')).toBe(4013);
    expect(croreToLakh('0.005')).toBe(0.5);
    expect(croreToLakh('1.2345')).toBe(123.45);
    expect(croreToLakh(croreInput(1442.07))).toBe(1442.07);
  });

  it('formats crore with 2 decimals, keeping up to 4 below ₹1 Cr', () => {
    expect(formatCrore(4013)).toBe('40.13');
    expect(formatCrore(5483.08)).toBe('54.83');
    expect(formatCrore(3.35)).toBe('0.0335');
    expect(formatCrore(0.5)).toBe('0.005');
    expect(formatCrore(1234567)).toBe('12,345.67');
    expect(formatCrore(null)).toBe('-');
    expect(formatCrore('')).toBe('-');
  });

  it('gives form inputs the crore value, empty when missing', () => {
    expect(croreInput(4013)).toBe('40.13');
    expect(croreInput(0)).toBe('0');
    expect(croreInput(null)).toBe('');
  });

  it('formats lakh for the project list, as 2.0 showed it', () => {
    expect(formatLakh(4013)).toBe('4,013.00');
    expect(formatLakh(123456.7)).toBe('1,23,456.70');
    expect(formatLakh(0.5)).toBe('0.50');
    expect(formatLakh(0)).toBe('0.00');
    expect(formatLakh(null)).toBe('-');
    expect(formatLakh('')).toBe('-');
  });

  it('takes the project form amounts in lakh, as 2.0 did', () => {
    expect(lakhInput(4013)).toBe('4013');
    expect(lakhInput(1442.07)).toBe('1442.07');
    expect(lakhInput(0)).toBe('0');
    expect(lakhInput(null)).toBe('');
    expect(lakhAmount('4013')).toBe(4013);
    expect(lakhAmount('0.505')).toBe(0.51);
    expect(lakhAmount(lakhInput(1442.07))).toBe(1442.07);
  });
});
