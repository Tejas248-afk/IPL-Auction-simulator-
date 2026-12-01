import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getIncrement, nextBidAmount, canAcquire, maxAllowedBid, validateBid, emptyTeamState, applyPurchase } from '../src/auction/rules.js';
import { DEFAULT_INCREMENTS } from '../src/config/defaults.js';

const cfg = { squadSize: 20, overseasLimit: 8, minIndian: 12, minBatters: 5, minBowlers: 5, minAllRounders: 2, minWicketkeepers: 1, bidIncrements: DEFAULT_INCREMENTS };
const indian = (id, role = 'BATTER') => ({ id, role, isOverseas: false, bowlingType: 'NONE', basePrice: 50 });
const overseas = (id, role = 'BATTER') => ({ id, role, isOverseas: true, bowlingType: 'NONE', basePrice: 50 });

test('bid increments follow configured tiers', () => {
  assert.equal(getIncrement(50, DEFAULT_INCREMENTS), 10);
  assert.equal(getIncrement(100, DEFAULT_INCREMENTS), 25);
  assert.equal(getIncrement(700, DEFAULT_INCREMENTS), 50);
  assert.equal(getIncrement(1500, DEFAULT_INCREMENTS), 100);
  assert.equal(nextBidAmount(null, 200, DEFAULT_INCREMENTS), 200);
  assert.equal(nextBidAmount(200, 200, DEFAULT_INCREMENTS), 225);
});

test('purse reserve keeps money for remaining slots', () => {
  const t = emptyTeamState(1, { purse: 2000 });
  for (let i = 0; i < 16; i++) applyPurchase(t, indian(i, ['BATTER', 'BOWLER', 'ALL_ROUNDER', 'WICKETKEEPER'][i % 4]), 0);
  // 4 slots remaining, purse 20 Cr: max bid keeps 3 × 0.20 Cr in reserve
  assert.equal(maxAllowedBid(t, cfg, 20), 2000 - 60);
});

test('overseas limit is enforced', () => {
  const t = emptyTeamState(1, { purse: 7500 });
  for (let i = 0; i < 8; i++) applyPurchase(t, overseas(i, i % 2 ? 'BOWLER' : 'BATTER'), 10);
  assert.equal(canAcquire(t, overseas(99), cfg).ok, false);
  assert.equal(canAcquire(t, indian(100), cfg).ok, true);
});

test('minimum Indian players and role minimums are protected', () => {
  const cfg2 = { ...cfg, overseasLimit: 20 };
  const t = emptyTeamState(1, { purse: 7500 });
  for (let i = 0; i < 8; i++) applyPurchase(t, overseas(i, ['BATTER', 'BOWLER', 'ALL_ROUNDER', 'WICKETKEEPER'][i % 4]), 10);
  // 12 slots left, 12 Indians still needed -> no more overseas allowed
  assert.equal(canAcquire(t, overseas(50), cfg2).ok, false);
  const full = emptyTeamState(2, { purse: 7500 });
  for (let i = 0; i < 20; i++) applyPurchase(full, indian(200 + i), 10);
  assert.equal(canAcquire(full, indian(300), cfg).ok, false);
});

test('validateBid rejects invalid bids', () => {
  const t = emptyTeamState(1, { purse: 7500 });
  const lot = { status: 'BIDDING', basePrice: 200, currentBid: 300, currentBidderId: 2 };
  assert.equal(validateBid({ team: t, player: indian(1), lot, amount: 310, cfg }).ok, false); // below increment
  assert.equal(validateBid({ team: t, player: indian(1), lot, amount: 325, cfg }).ok, true);
  assert.equal(validateBid({ team: t, player: indian(1), lot: { ...lot, currentBidderId: 1 }, amount: 325, cfg }).ok, false); // already highest
  assert.equal(validateBid({ team: t, player: indian(1), lot: { ...lot, status: 'SOLD' }, amount: 325, cfg }).ok, false);
  const poor = emptyTeamState(3, { purse: 500 });
  assert.equal(validateBid({ team: poor, player: indian(1), lot, amount: 325, cfg }).ok, false); // 5 Cr - 19×0.2 reserve = 1.2 Cr max
});
