// CSR amounts are stored in lakh (as in 2.0 and the report queries) and shown in crore.
// 1 crore = 100 lakh. Two decimals, except below ₹1 Cr where up to 4 are kept, so a
// ₹50,000 project (0.5 lakh) still reads ₹0.005 Cr instead of rounding away.
export const lakhToCrore = (lakh) => Number(lakh) / 100;

// Crore typed in a form -> lakh to store, to the paisa-level 2 decimals the columns hold
export const croreToLakh = (crore) => Math.round(Number(crore) * 10000) / 100;

// Stored lakh -> "1,234.56" crore text, '-' when missing
export const formatCrore = (lakh) => {
  if (lakh == null || lakh === '') return '-';
  const crore = lakhToCrore(lakh);
  return crore.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: Math.abs(crore) < 1 ? 4 : 2 });
};

// Stored lakh -> "1,234.56" lakh text, '-' when missing (the project list shows lakh, as 2.0 did)
export const formatLakh = (lakh) => {
  if (lakh == null || lakh === '') return '-';
  return Number(lakh).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

// Stored lakh -> lakh value for a form input ('' when missing); the project form takes lakh, as 2.0 did
export const lakhInput = (lakh) => (lakh != null && lakh !== '' ? String(Number(Number(lakh).toFixed(2))) : '');

// Lakh typed in a form -> lakh to store, to the 2 decimals the columns hold
export const lakhAmount = (text) => Math.round(Number(text) * 100) / 100;

// Stored lakh -> crore value for a form input ('' when missing)
export const croreInput = (lakh) => (lakh != null && lakh !== '' ? String(Number(lakhToCrore(lakh).toFixed(4))) : '');
