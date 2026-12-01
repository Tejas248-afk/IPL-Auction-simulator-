// Pure, deterministic auction rules. No I/O – fully unit-testable.
// All amounts are integer lakhs.

export const ROLE_KEYS = ['BATTER', 'BOWLER', 'ALL_ROUNDER', 'WICKETKEEPER'];

/** Bid step for the CURRENT price. increments: [{upTo: lakhs|null, step: lakhs}] sorted ascending. */
export function getIncrement(current, increments) {
  for (const tier of increments) {
    if (tier.upTo == null || current < tier.upTo) return tier.step;
  }
  return increments[increments.length - 1].step;
}

/** Minimum valid next bid. First bid on a lot must equal (or exceed) the base price. */
export function nextBidAmount(currentBid, basePrice, increments) {
  if (currentBid == null) return basePrice;
  return currentBid + getIncrement(currentBid, increments);
}

export function emptyTeamState(id, extra = {}) {
  return {
    id, purse: 0, spent: 0, playerCount: 0, overseasCount: 0, indianCount: 0,
    roleCounts: { BATTER: 0, BOWLER: 0, ALL_ROUNDER: 0, WICKETKEEPER: 0 }, paceCount: 0, spinCount: 0, players: [], ...extra,
  };
}

/** Add a player to an in-memory team state (mirrors the DB transaction). */
export function applyPurchase(team, player, price) {
  team.purse -= price; team.spent += price; team.playerCount += 1;
  if (player.isOverseas) team.overseasCount += 1; else team.indianCount += 1;
  team.roleCounts[player.role] = (team.roleCounts[player.role] || 0) + 1;
  if (player.bowlingType === 'PACE' && (player.role === 'BOWLER' || player.role === 'ALL_ROUNDER')) team.paceCount += 1;
  if (player.bowlingType === 'SPIN' && (player.role === 'BOWLER' || player.role === 'ALL_ROUNDER')) team.spinCount += 1;
  team.players.push({ ...player, price });
  return team;
}

/** Minimum role counts required in a completed squad. */
export function roleMinimums(cfg) {
  return { BATTER: cfg.minBatters ?? 0, BOWLER: cfg.minBowlers ?? 0, ALL_ROUNDER: cfg.minAllRounders ?? 0, WICKETKEEPER: cfg.minWicketkeepers ?? 0 };
}

/**
 * Can `team` legally add `player` to its squad (ignoring price)?
 * Returns { ok, reason }.
 */
export function canAcquire(team, player, cfg) {
  const remaining = cfg.squadSize - team.playerCount;
  if (remaining <= 0) return { ok: false, reason: 'Squad is already complete' };
  if (player.isOverseas && team.overseasCount >= cfg.overseasLimit) return { ok: false, reason: `Overseas limit (${cfg.overseasLimit}) reached` };
  const after = remaining - 1;
  const indianAfter = team.indianCount + (player.isOverseas ? 0 : 1);
  if (indianAfter + after < cfg.minIndian) return { ok: false, reason: `Must keep slots for at least ${cfg.minIndian} Indian players` };
  const mins = roleMinimums(cfg);
  let deficit = 0;
  for (const r of ROLE_KEYS) {
    const c = (team.roleCounts[r] || 0) + (player.role === r ? 1 : 0);
    deficit += Math.max(0, mins[r] - c);
  }
  if (deficit > after) return { ok: false, reason: 'Remaining slots are needed to meet role minimums' };
  return { ok: true, reason: null };
}

/**
 * Highest amount a team may bid while keeping enough purse to fill every remaining slot
 * at the minimum reserve price.
 */
export function maxAllowedBid(team, cfg, reservePrice = 20) {
  const remaining = cfg.squadSize - team.playerCount;
  if (remaining <= 0) return 0;
  return Math.max(0, team.purse - (remaining - 1) * reservePrice);
}

/**
 * Validate a bid. Returns { ok, reason, amount }.
 * lot: { basePrice, currentBid, currentBidderId, status }
 */
export function validateBid({ team, player, lot, amount, cfg, reservePrice = 20 }) {
  if (!lot || lot.status !== 'BIDDING') return { ok: false, reason: 'No player is open for bidding' };
  if (lot.currentBidderId === team.id) return { ok: false, reason: 'You already hold the highest bid' };
  const min = nextBidAmount(lot.currentBid, lot.basePrice, cfg.bidIncrements);
  const value = amount == null ? min : Math.round(Number(amount));
  if (!Number.isFinite(value)) return { ok: false, reason: 'Invalid bid amount' };
  if (value < min) return { ok: false, reason: `Bid must be at least ₹${(min / 100).toFixed(2)} Cr` };
  if (value % 5 !== 0) return { ok: false, reason: 'Bids must be in multiples of ₹0.05 Cr' };
  if (value > min + 2000) return { ok: false, reason: 'Bid jump is too large' };
  const acq = canAcquire(team, player, cfg);
  if (!acq.ok) return { ok: false, reason: acq.reason };
  const max = maxAllowedBid(team, cfg, reservePrice);
  if (value > max) return { ok: false, reason: `Bid exceeds your maximum of ₹${(max / 100).toFixed(2)} Cr (purse reserved for remaining slots)` };
  return { ok: true, reason: null, amount: value };
}

/** Target squad composition used by AI planning (scaled to squad size). */
export function targetComposition(squadSize) {
  const k = squadSize / 20;
  return {
    BATTER: Math.round(6 * k), WICKETKEEPER: Math.max(1, Math.round(2 * k)), ALL_ROUNDER: Math.round(5 * k), BOWLER: Math.round(7 * k),
    PACE: Math.round(6 * k), SPIN: Math.round(3 * k),
  };
}

/** Deterministic pseudo-random number in [0,1) from integer seeds (mulberry32 on a hash). */
export function seededRandom(...seeds) {
  let h = 2166136261;
  for (const s of seeds) { h ^= Number(s) | 0; h = Math.imul(h, 16777619); }
  let t = (h += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
