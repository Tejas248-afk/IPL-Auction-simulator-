// Money is stored as integer lakhs. 100 lakhs = 1 crore.
export const toCrore = (lakhs) => (lakhs == null ? null : Math.round(lakhs) / 100);
export const fromCrore = (crore) => Math.round(Number(crore) * 100);
export function formatCr(lakhs) {
  if (lakhs == null) return '—';
  const cr = lakhs / 100;
  return `₹${cr % 1 === 0 ? cr.toFixed(0) : cr.toFixed(2).replace(/0$/, '')} Cr`;
}
