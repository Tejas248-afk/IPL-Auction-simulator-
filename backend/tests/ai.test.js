import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluatePlayer, chooseAiBid, marketValue } from '../src/ai/aiManager.js';
import { emptyTeamState, applyPurchase, maxAllowedBid } from '../src/auction/rules.js';
import { TEAMS } from '../data/teams.js';
import { PLAYERS } from '../data/players.js';
import { playerFromTuple } from '../src/utils/playerUtils.js';
import { DEFAULT_INCREMENTS } from '../src/config/defaults.js';

const cfg = { squadSize: 20, overseasLimit: 8, minIndian: 12, minBatters: 5, minBowlers: 5, minAllRounders: 2, minWicketkeepers: 1, startingPurse: 7500, bidIncrements: DEFAULT_INCREMENTS };
const pool = PLAYERS.map((t, i) => ({ id: i + 1, ...playerFromTuple(t) }));
const byName = (n) => pool.find((p) => p.fullName === n);
const ctx = (extra = {}) => ({ cfg, difficulty: 'MEDIUM', auctionId: 7, pending: pool, reservePrice: 20, startPurse: 7500, ...extra });
const team = (id) => emptyTeamState(id, { purse: 7500 });

test('market value increases with rating', () => {
  assert.ok(marketValue(95) > marketValue(85));
  assert.ok(marketValue(85) > marketValue(70));
  assert.equal(marketValue(50), 20);
});

test('evaluation is deterministic and never exceeds the allowed maximum', () => {
  const t = team(1);
  const p = byName('Jasprit Bumrah');
  const a = evaluatePlayer(t, p, TEAMS[1].personality, ctx());
  const b = evaluatePlayer(t, p, TEAMS[1].personality, ctx());
  assert.equal(a.willingness, b.willingness);
  assert.ok(a.willingness <= maxAllowedBid(t, cfg, 20));
  assert.ok(a.willingness >= p.basePrice);
});

test('AI will not value overseas players once the overseas limit is reached', () => {
  const t = team(1);
  pool.filter((p) => p.isOverseas).slice(0, 8).forEach((p) => applyPurchase(t, p, 50));
  assert.equal(evaluatePlayer(t, byName('Pat Cummins'), TEAMS[0].personality, ctx()).willingness, 0);
});

test('AI with a full squad does not bid', () => {
  const t = team(1);
  pool.filter((p) => !p.isOverseas).slice(0, 20).forEach((p) => applyPurchase(t, p, 10));
  assert.equal(evaluatePlayer(t, byName('Virat Kohli'), TEAMS[0].personality, ctx()).willingness, 0);
});

test('KKR personality values all-rounders more than a neutral-for-AR franchise', () => {
  const p = byName('Hardik Pandya');
  const kkr = evaluatePlayer(team(1), p, TEAMS.find((t) => t.code === 'KKR').personality, ctx({ difficulty: 'HARD' }));
  const rcb = evaluatePlayer(team(1), p, TEAMS.find((t) => t.code === 'RCB').personality, ctx({ difficulty: 'HARD' }));
  assert.ok(kkr.willingness > rcb.willingness);
});

test('difficulty scales AI spending', () => {
  const p = byName('Rashid Khan');
  const easy = evaluatePlayer(team(1), p, TEAMS[4].personality, ctx({ difficulty: 'EASY' }));
  const hard = evaluatePlayer(team(1), p, TEAMS[4].personality, ctx({ difficulty: 'HARD' }));
  assert.ok(hard.willingness > easy.willingness);
});

test('chooseAiBid never picks the current highest bidder and stops above willingness', () => {
  const ai = TEAMS.slice(0, 3).map((t, i) => ({ team: team(i + 1), personality: t.personality }));
  const p = byName('Shubman Gill');
  const lot = { basePrice: p.basePrice, currentBid: 300, currentBidderId: 1 };
  for (let k = 0; k < 20; k++) {
    const c = chooseAiBid(ai, p, lot, { ...ctx(), cache: new Map() }, () => k / 20);
    if (c) assert.notEqual(c.teamId, 1);
  }
  const tooHigh = { basePrice: p.basePrice, currentBid: 7000, currentBidderId: 1 };
  assert.equal(chooseAiBid(ai, p, tooHigh, { ...ctx(), cache: new Map() }, () => 0.5), null);
});
