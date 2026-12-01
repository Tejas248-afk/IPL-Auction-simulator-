// Default game configuration (custom game rules, not official IPL regulations).
export const DEFAULT_INCREMENTS = [
  { upTo: 100, step: 10 }, // below ₹1 Cr: +₹0.10 Cr
  { upTo: 500, step: 25 }, // ₹1–5 Cr: +₹0.25 Cr
  { upTo: 1000, step: 50 }, // ₹5–10 Cr: +₹0.50 Cr
  { upTo: null, step: 100 }, // above ₹10 Cr: +₹1 Cr
];
export const DEFAULT_WEIGHTS = { batting: 25, bowling: 25, allRounder: 15, wicketkeeping: 10, form: 10, balance: 10, bench: 5 };
export const DEFAULT_CATEGORY_ORDER = ['MARQUEE', 'BATTER', 'ALL_ROUNDER', 'WICKETKEEPER', 'FAST_BOWLER', 'SPIN_BOWLER', 'UNCAPPED'];
export const DEFAULT_CONFIG = {
  startingPurse: 7500, squadSize: 20, overseasLimit: 8, minIndian: 12,
  minBatters: 5, minBowlers: 5, minAllRounders: 2, minWicketkeepers: 1,
  countdownSeconds: 8, defaultDifficulty: 'MEDIUM',
  bidIncrements: JSON.stringify(DEFAULT_INCREMENTS),
  scoringWeights: JSON.stringify(DEFAULT_WEIGHTS),
  categoryOrder: JSON.stringify(DEFAULT_CATEGORY_ORDER),
};
