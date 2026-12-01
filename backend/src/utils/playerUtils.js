// Shared helpers that turn raw player data into normalised DB records.
// Game ratings are editorial estimates and are always labelled as such.

export const ROLES = ['BATTER', 'BOWLER', 'ALL_ROUNDER', 'WICKETKEEPER'];
export const CATEGORIES = ['MARQUEE', 'BATTER', 'ALL_ROUNDER', 'WICKETKEEPER', 'FAST_BOWLER', 'SPIN_BOWLER', 'UNCAPPED'];
export const BOWLING_STYLES = {
  RF: ['Right-arm fast', 'PACE'], RFM: ['Right-arm fast-medium', 'PACE'], RM: ['Right-arm medium', 'PACE'],
  LF: ['Left-arm fast', 'PACE'], LFM: ['Left-arm fast-medium', 'PACE'], LM: ['Left-arm medium', 'PACE'],
  OB: ['Right-arm off-break', 'SPIN'], SLA: ['Slow left-arm orthodox', 'SPIN'], LB: ['Right-arm leg-break', 'SPIN'],
  LWS: ['Left-arm wrist-spin', 'SPIN'],
};
const ROLE_CODES = { BAT: 'BATTER', BOWL: 'BOWLER', AR: 'ALL_ROUNDER', WK: 'WICKETKEEPER' };
const POS_CODES = { T: 'TOP', M: 'MIDDLE', F: 'FINISHER', L: 'LOWER' };
const NATIONALITY = {
  India: 'Indian', Australia: 'Australian', England: 'English', 'South Africa': 'South African', 'New Zealand': 'New Zealander',
  'West Indies': 'West Indian', Afghanistan: 'Afghan', 'Sri Lanka': 'Sri Lankan', Bangladesh: 'Bangladeshi',
};

const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, Math.round(v)));

export function computeOverall({ role, battingRating = 0, bowlingRating = 0, keepingRating = 0 }) {
  const bat = battingRating || 0; const bowl = bowlingRating || 0;
  switch (role) {
    case 'BATTER': return clamp(bat);
    case 'BOWLER': return clamp(bowl + Math.max(0, bat - 40) * 0.08);
    case 'WICKETKEEPER': return clamp(bat * 0.88 + (keepingRating || 70) * 0.14);
    case 'ALL_ROUNDER': default: {
      const hi = Math.max(bat, bowl); const lo = Math.min(bat, bowl);
      return clamp(hi * 0.62 + lo * 0.38 + 6);
    }
  }
}

export function deriveCategory(p) {
  if (p.overallRating >= 88) return 'MARQUEE';
  if (p.isUncapped) return 'UNCAPPED';
  if (p.role === 'WICKETKEEPER') return 'WICKETKEEPER';
  if (p.role === 'ALL_ROUNDER') return 'ALL_ROUNDER';
  if (p.role === 'BOWLER') return p.bowlingType === 'SPIN' ? 'SPIN_BOWLER' : 'FAST_BOWLER';
  return 'BATTER';
}

// Base prices (lakhs): 200, 150, 100, 75, 50, 30; uncapped 30/20.
export function deriveBasePrice(p) {
  const o = p.overallRating;
  if (p.isUncapped) return o >= 74 ? 30 : 20;
  if (o >= 88) return 200;
  if (o >= 83) return 150;
  if (o >= 78) return 100;
  if (o >= 73) return 75;
  if (o >= 67) return 50;
  return 30;
}

export function playerFromTuple(t) {
  const [fullName, country, roleCode, hand, bowlCode, posCode, bat, bowl, uncapped, keep] = t;
  const role = ROLE_CODES[roleCode];
  const style = BOWLING_STYLES[bowlCode];
  const p = {
    fullName, country, nationality: NATIONALITY[country] || country,
    role,
    battingStyle: hand === 'L' ? 'Left-hand bat' : 'Right-hand bat',
    bowlingStyle: style ? style[0] : null,
    bowlingType: style && bowl >= 40 ? style[1] : 'NONE',
    battingPosition: POS_CODES[posCode] || 'MIDDLE',
    isOverseas: country !== 'India',
    isUncapped: !!uncapped,
    battingRating: bat, bowlingRating: bowl,
    keepingRating: role === 'WICKETKEEPER' ? (keep || 72) : 0,
    fieldingRating: 60,
    formRating: null,
    statsSource: null,
    statsReferenceSeason: null,
    statsLastUpdated: null,
    statsVerified: false,
    recentForm: null,
  };
  p.overallRating = computeOverall(p);
  p.category = deriveCategory(p);
  p.basePrice = deriveBasePrice(p);
  return p;
}

// Normalise an imported record (CSV/JSON row or admin form) into a valid Player record.
const INT_FIELDS = ['iplMatches', 'iplRuns', 'iplHundreds', 'iplFifties', 'iplWickets', 'iplCatches', 'iplStumpings', 'battingRating', 'bowlingRating', 'keepingRating', 'fieldingRating', 'formRating', 'basePrice', 'auctionOrder'];
const FLOAT_FIELDS = ['iplBattingAverage', 'iplStrikeRate', 'iplBowlingAverage', 'iplEconomy'];
const STR_FIELDS = ['fullName', 'country', 'nationality', 'dateOfBirth', 'battingStyle', 'bowlingStyle', 'iplHighestScore', 'iplBestBowling', 'recentForm', 'statsSource', 'statsReferenceSeason', 'statsLastUpdated', 'imageUrl'];
const toBool = (v) => (typeof v === 'boolean' ? v : ['true', '1', 'yes', 'y'].includes(String(v).trim().toLowerCase()));
const isBlank = (v) => v === undefined || v === null || String(v).trim() === '' || String(v).trim().toUpperCase() === 'NA';

export function normalisePlayerInput(input, { partial = false } = {}) {
  const out = {}; const errors = [];
  for (const f of STR_FIELDS) if (f in input) out[f] = isBlank(input[f]) ? null : String(input[f]).trim().slice(0, 300);
  for (const f of INT_FIELDS) if (f in input) {
    if (isBlank(input[f])) out[f] = null; else {
      const n = Number(input[f]); if (!Number.isFinite(n)) errors.push(`${f} must be a number`); else out[f] = Math.round(n);
    }
  }
  for (const f of FLOAT_FIELDS) if (f in input) {
    if (isBlank(input[f])) out[f] = null; else {
      const n = Number(input[f]); if (!Number.isFinite(n)) errors.push(`${f} must be a number`); else out[f] = n;
    }
  }
  if ('basePriceCrore' in input && !isBlank(input.basePriceCrore)) out.basePrice = Math.round(Number(input.basePriceCrore) * 100);
  for (const f of ['isOverseas', 'isUncapped', 'statsVerified']) if (f in input && !isBlank(input[f])) out[f] = toBool(input[f]);
  if ('role' in input) {
    const r = String(input.role || '').trim().toUpperCase().replace(/[-\s]/g, '_');
    const mapped = { BAT: 'BATTER', BATSMAN: 'BATTER', BOWL: 'BOWLER', AR: 'ALL_ROUNDER', ALLROUNDER: 'ALL_ROUNDER', WK: 'WICKETKEEPER', KEEPER: 'WICKETKEEPER' }[r] || r;
    if (!ROLES.includes(mapped)) errors.push(`role must be one of ${ROLES.join(', ')}`); else out.role = mapped;
  }
  if ('bowlingType' in input && !isBlank(input.bowlingType)) {
    const b = String(input.bowlingType).toUpperCase(); if (!['PACE', 'SPIN', 'NONE'].includes(b)) errors.push('bowlingType must be PACE, SPIN or NONE'); else out.bowlingType = b;
  }
  if ('battingPosition' in input && !isBlank(input.battingPosition)) {
    const b = String(input.battingPosition).toUpperCase(); if (!['TOP', 'MIDDLE', 'FINISHER', 'LOWER'].includes(b)) errors.push('battingPosition must be TOP, MIDDLE, FINISHER or LOWER'); else out.battingPosition = b;
  }
  if ('category' in input && !isBlank(input.category)) {
    const c = String(input.category).toUpperCase(); if (!CATEGORIES.includes(c)) errors.push(`category must be one of ${CATEGORIES.join(', ')}`); else out.category = c;
  }
  for (const f of ['battingRating', 'bowlingRating', 'keepingRating', 'fieldingRating', 'formRating']) {
    if (out[f] != null && (out[f] < 0 || out[f] > 100)) errors.push(`${f} must be between 0 and 100`);
  }
  if (out.basePrice != null && (out.basePrice < 5 || out.basePrice > 5000)) errors.push('basePrice must be between 5 and 5000 lakhs');
  if (!partial) {
    if (!out.fullName) errors.push('fullName is required');
    if (!out.country) errors.push('country is required');
    if (!out.role) errors.push('role is required');
  }
  if (out.country && !('isOverseas' in out) && !partial) out.isOverseas = out.country.toLowerCase() !== 'india';
  if (!partial && !out.nationality && out.country) out.nationality = out.country;
  return { data: out, errors };
}

// Fill derived fields (overall/category/basePrice) for a complete record.
export function finalisePlayer(record) {
  const p = { battingRating: 50, bowlingRating: 0, keepingRating: 0, fieldingRating: 60, bowlingType: 'NONE', battingPosition: 'MIDDLE', isUncapped: false, ...record };
  if (p.role === 'WICKETKEEPER' && !p.keepingRating) p.keepingRating = 70;
  p.overallRating = computeOverall(p);
  if (!p.category) p.category = deriveCategory(p);
  if (!p.basePrice) p.basePrice = deriveBasePrice(p);
  return p;
}

export function serializePlayer(p) {
  if (!p) return p;
  return { ...p, basePriceCr: p.basePrice / 100 };
}
