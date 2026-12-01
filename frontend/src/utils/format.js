export function formatCr(lakhs, { short = false } = {}) {
  if (lakhs == null) return '—';
  const cr = lakhs / 100;
  const s = Number.isInteger(cr) ? cr.toFixed(0) : cr.toFixed(2).replace(/0$/, '');
  return short ? `₹${s}Cr` : `₹${s} Cr`;
}
export const ROLE_LABEL = { BATTER: 'Batter', BOWLER: 'Bowler', ALL_ROUNDER: 'All-rounder', WICKETKEEPER: 'Wicketkeeper' };
export const ROLE_SHORT = { BATTER: 'BAT', BOWLER: 'BOWL', ALL_ROUNDER: 'AR', WICKETKEEPER: 'WK' };
export const CATEGORY_LABEL = { MARQUEE: 'Marquee', BATTER: 'Batters', ALL_ROUNDER: 'All-rounders', WICKETKEEPER: 'Wicketkeepers', FAST_BOWLER: 'Fast bowlers', SPIN_BOWLER: 'Spin bowlers', UNCAPPED: 'Uncapped' };
export const POSITION_LABEL = { TOP: 'Top order', MIDDLE: 'Middle order', FINISHER: 'Finisher', LOWER: 'Lower order' };
export const initials = (name = '') => name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
export const fmtDate = (d) => (d ? new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
export const stat = (v, digits) => (v == null ? '—' : digits != null ? Number(v).toFixed(digits) : v);
export function ratingColor(r) {
  if (r >= 88) return 'text-gold-300';
  if (r >= 80) return 'text-emerald-300';
  if (r >= 70) return 'text-sky-300';
  return 'text-slate-300';
}

/** Team accent colour with enough contrast on the dark theme (falls back to the secondary colour, then gold). */
export function teamAccent(team) {
  if (!team) return '#e8c25a';
  const lum = (hex) => { const h = (hex || '').replace('#', ''); if (h.length !== 6) return 0; const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  if (lum(team.primaryColor) >= 0.2) return team.primaryColor;
  if (lum(team.secondaryColor) >= 0.2) return team.secondaryColor;
  return '#e8c25a';
}
