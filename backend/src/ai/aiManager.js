// AI auction manager: deterministic valuation + bidding decisions.
// No external LLM is used. Randomness is seeded per (auction, team, player) so decisions are reproducible and testable;
// only bid *timing* is randomised by the runner.
import { canAcquire, maxAllowedBid, nextBidAmount, targetComposition, seededRandom } from '../auction/rules.js';

export const DIFFICULTY = {
  EASY: { label: 'Easy', budgetFactor: 0.8, noise: 0.16, planning: 0.4, bidChance: 0.75 },
  MEDIUM: { label: 'Medium', budgetFactor: 1.0, noise: 0.1, planning: 0.75, bidChance: 0.9 },
  HARD: { label: 'Hard', budgetFactor: 1.12, noise: 0.05, planning: 1.0, bidChance: 1.0 },
};

export const NEUTRAL_PERSONALITY = {
  label: 'Autopilot', aggression: 1, star: 1, experience: 1, youth: 1, allRounder: 1, powerHitting: 1,
  pace: 1, spin: 1, batting: 1, bowling: 1, value: 1, discipline: 1.05,
};

/** Market value curve (lakhs) from a 0-100 overall game rating. */
export function marketValue(overall) {
  if (overall <= 55) return 20;
  const x = (overall - 55) / 40;
  return Math.round(20 + 1350 * Math.pow(Math.min(x, 1.05), 2.2));
}

/**
 * Evaluate a player for a team and return the maximum the AI is willing to pay (lakhs), plus a breakdown.
 * ctx: { cfg, difficulty, auctionId, pending: [players still to be auctioned], reservePrice, startPurse }
 */
export function evaluatePlayer(team, player, personality, ctx) {
  const { cfg } = ctx;
  const diff = DIFFICULTY[ctx.difficulty] || DIFFICULTY.MEDIUM;
  const p = personality || NEUTRAL_PERSONALITY;
  const reasons = [];
  const acq = canAcquire(team, player, cfg);
  if (!acq.ok) return { willingness: 0, reasons: [acq.reason] };
  const cap = maxAllowedBid(team, cfg, ctx.reservePrice);
  if (cap < player.basePrice) return { willingness: 0, reasons: ['Cannot afford base price'] };

  // 1. Player quality (rating) and recent form
  let value = marketValue(player.overallRating);
  if (player.formRating != null) value *= 1 + (player.formRating - 50) / 250;

  // 2. Role need vs target composition
  const target = targetComposition(cfg.squadSize);
  const have = team.roleCounts[player.role] || 0;
  const need = target[player.role] - have;
  let needMult = need > 0 ? 1 + 0.07 * Math.min(need, 3) : have >= target[player.role] + 2 ? 0.35 : 0.7;
  if (player.bowlingType === 'PACE' && (player.role === 'BOWLER' || player.role === 'ALL_ROUNDER')) {
    needMult *= team.paceCount < target.PACE ? 1.08 : 0.9;
  }
  if (player.bowlingType === 'SPIN' && (player.role === 'BOWLER' || player.role === 'ALL_ROUNDER')) {
    needMult *= team.spinCount < target.SPIN ? 1.1 : 0.85;
  }
  // Blend need weighting by planning skill (easy AIs plan less)
  needMult = 1 + (needMult - 1) * diff.planning;
  value *= needMult;
  if (need > 0) reasons.push(`Needs ${player.role.toLowerCase().replace('_', '-')}s`);

  // 3. Personality preferences
  let pm = 1;
  if (player.overallRating >= 85) pm *= p.star;
  if (!player.isUncapped && player.overallRating >= 75) pm *= p.experience;
  if (player.isUncapped) pm *= p.youth;
  if (player.role === 'ALL_ROUNDER') pm *= p.allRounder;
  if (player.role === 'BATTER' || player.role === 'WICKETKEEPER') pm *= p.batting;
  if (player.role === 'BOWLER') pm *= p.bowling;
  if ((player.battingPosition === 'TOP' || player.battingPosition === 'FINISHER') && player.battingRating >= 78) pm *= p.powerHitting;
  if (player.bowlingType === 'PACE' && player.bowlingRating >= 75) pm *= p.pace;
  if (player.bowlingType === 'SPIN' && player.bowlingRating >= 72) pm *= p.spin;
  value *= pm;

  // 4. Overseas / Indian slot pressure
  const remaining = cfg.squadSize - team.playerCount;
  if (player.isOverseas) {
    const osLeft = cfg.overseasLimit - team.overseasCount;
    if (osLeft <= 2) value *= 0.85; // save last overseas slots for great value
  } else {
    const indianNeeded = cfg.minIndian - team.indianCount;
    if (indianNeeded >= remaining - 1) value *= 1.12;
  }

  // 5. Scarcity of comparable players still to come
  const comparable = (ctx.pending || []).filter((o) => o.id !== player.id && o.role === player.role && o.overallRating >= player.overallRating - 3).length;
  if (comparable <= 2) { value *= 1.12; reasons.push('Few comparable players left'); } else if (comparable >= 10) value *= 0.93;

  // 6. Purse health: money per remaining slot vs. a fair share
  const fairShare = (ctx.startPurse || cfg.startingPurse) / cfg.squadSize;
  const perSlot = team.purse / Math.max(1, remaining);
  value *= Math.min(1.45, Math.max(0.55, Math.pow(perSlot / fairShare, 0.55)));

  // 7. Urgency when the pool is running out
  const acquirable = (ctx.pending || []).filter((o) => o.id !== player.id && canAcquire(team, o, cfg).ok).length;
  if (acquirable < remaining * 1.5) { value *= 1.25; reasons.push('Pool running out'); }
  if (acquirable < remaining) value = Math.max(value, player.basePrice * 1.5);

  // 8. Personality aggression, difficulty, deterministic noise
  const noiseAmp = diff.noise / (p.discipline || 1);
  const noise = 1 + (seededRandom(ctx.auctionId || 1, team.id, player.id) * 2 - 1) * noiseAmp;
  value *= p.aggression * diff.budgetFactor * noise;

  // 9. Budget discipline: never sink too much of the free purse into one player while many slots remain
  const spendable = cap;
  if (remaining > 3) {
    const share = remaining > 12 ? 0.3 : remaining > 6 ? 0.4 : 0.55;
    value = Math.min(value, spendable * share * (diff.planning >= 1 ? 1 : 1.15) + fairShare * 0.25);
  }

  let willingness = Math.round(Math.min(cap, value) / 5) * 5;
  if (willingness < player.basePrice) willingness = 0;
  return { willingness, reasons };
}

/**
 * Pick which AI (if any) places the next bid.
 * aiTeams: [{ team, personality }]; lot: { basePrice, currentBid, currentBidderId }
 * rng: () => number (injectable for tests)
 * Returns { teamId, amount } or null.
 */
export function chooseAiBid(aiTeams, player, lot, ctx, rng = Math.random) {
  const diff = DIFFICULTY[ctx.difficulty] || DIFFICULTY.MEDIUM;
  const next = nextBidAmount(lot.currentBid, lot.basePrice, ctx.cfg.bidIncrements);
  const candidates = [];
  for (const { team, personality } of aiTeams) {
    if (team.id === lot.currentBidderId) continue;
    const ev = ctx.cache?.get(team.id) ?? evaluatePlayer(team, player, personality, ctx);
    ctx.cache?.set(team.id, ev);
    if (ev.willingness >= next) {
      const headroom = (ev.willingness - next) / ev.willingness;
      const bargain = ev.willingness > 0 ? 1 - next / ev.willingness : 0;
      const eagerness = (0.4 + headroom) * (personality?.aggression || 1) * (1 + bargain * ((personality?.value || 1) - 1) * 2) * (0.6 + rng() * 0.8);
      candidates.push({ teamId: team.id, eagerness, willingness: ev.willingness });
    }
  }
  if (!candidates.length) return null;
  if (rng() > diff.bidChance && lot.currentBid != null) return null; // occasional hesitation
  candidates.sort((a, b) => b.eagerness - a.eagerness);
  return { teamId: candidates[0].teamId, amount: next, competitors: candidates.length };
}
