// Template-based auction commentary (no external LLM). Lines describe game events only.
import { formatCr } from '../utils/money.js';

const pick = (arr, seed) => arr[Math.abs(seed) % arr.length];
const roleText = { BATTER: 'batter', BOWLER: 'bowler', ALL_ROUNDER: 'all-rounder', WICKETKEEPER: 'wicketkeeper-batter' };

export function lotOpenLine(player, lot, seed = 0) {
  const r = roleText[player.role] || 'player';
  return pick([
    `Lot ${lot}: ${player.fullName}, the ${player.nationality} ${r}, comes up at a base price of ${formatCr(player.basePrice)}.`,
    `Next on the block — ${player.fullName} (${player.country}). Base price ${formatCr(player.basePrice)}.`,
    `${player.fullName} is up now. ${player.isUncapped ? 'An uncapped prospect' : `A ${r}`} with a game rating of ${player.overallRating}.`,
  ], seed + player.id);
}

export function bidLine(teamShort, amount, bidsOnLot, seed = 0) {
  if (bidsOnLot === 1) return pick([`${teamShort} open the bidding at ${formatCr(amount)}.`, `${teamShort} raise the paddle first — ${formatCr(amount)}.`], seed);
  if (bidsOnLot >= 8) return pick([`A real bidding war! ${teamShort} go to ${formatCr(amount)}.`, `${teamShort} refuse to back down — ${formatCr(amount)}.`], seed);
  return pick([`${teamShort} bid ${formatCr(amount)}.`, `${formatCr(amount)} from ${teamShort}.`, `${teamShort} are in at ${formatCr(amount)}.`], seed);
}

export function soldLine(player, teamName, price, seed = 0) {
  const ratio = price / player.basePrice;
  if (ratio >= 6) return pick([`SOLD! ${player.fullName} goes to ${teamName} for a massive ${formatCr(price)}!`, `What a buy — ${teamName} land ${player.fullName} for ${formatCr(price)}, ${ratio.toFixed(1)}x the base price.`], seed);
  if (ratio <= 1.05) return pick([`SOLD to ${teamName} at base price — ${player.fullName} for ${formatCr(price)}. Could be a steal.`, `${teamName} pick up ${player.fullName} for just ${formatCr(price)}.`], seed);
  return pick([`SOLD! ${player.fullName} joins ${teamName} for ${formatCr(price)}.`, `${teamName} secure ${player.fullName} — ${formatCr(price)}.`], seed);
}

export function unsoldLine(player, seed = 0) {
  return pick([`${player.fullName} goes UNSOLD.`, `No takers for ${player.fullName} at ${formatCr(player.basePrice)} — unsold.`], seed);
}
