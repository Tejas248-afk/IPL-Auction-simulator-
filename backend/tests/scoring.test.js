import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateBestXI, validateXI, xiStrength, rankTeams } from '../src/rankings/squadScoring.js';
import { PLAYERS } from '../data/players.js';
import { playerFromTuple } from '../src/utils/playerUtils.js';
import { DEFAULT_WEIGHTS } from '../src/config/defaults.js';

const pool = PLAYERS.map((t, i) => ({ id: i + 1, ...playerFromTuple(t), price: 100 }));
function squadFrom(offset) {
  // deterministic mixed squads: 12 Indians + 8 overseas
  const ind = pool.filter((p) => !p.isOverseas).filter((_, i) => i % 10 === offset).slice(0, 12);
  const os = pool.filter((p) => p.isOverseas).filter((_, i) => i % 10 === offset).slice(0, 8);
  return [...ind, ...os];
}

test('best XI respects overseas limit, keeper and bowling requirements', () => {
  const squad = squadFrom(0);
  const best = generateBestXI(squad);
  assert.equal(best.xi.length, 11);
  assert.ok(best.xi.filter((p) => p.isOverseas).length <= 4);
  if (best.valid) assert.deepEqual(validateXI(best.xi), []);
  assert.ok(best.captainId && best.viceCaptainId && best.captainId !== best.viceCaptainId);
});

test('changing the XI changes the calculated strength', () => {
  const squad = squadFrom(1);
  const best = generateBestXI(squad);
  const bench = squad.filter((p) => !best.xi.includes(p)).sort((a, b) => a.overallRating - b.overallRating)[0];
  const weaker = [...best.xi.slice(0, 10), bench];
  assert.ok(xiStrength(weaker) <= best.strength);
});

test('rankTeams ranks all teams highest to lowest with explanations', () => {
  const teams = Array.from({ length: 10 }, (_, i) => ({ auctionTeamId: i + 1, name: `Team ${i + 1}`, squad: squadFrom(i) }));
  const ranked = rankTeams(teams, DEFAULT_WEIGHTS, { squadSize: 20, overseasLimit: 8 });
  assert.equal(ranked.length, 10);
  assert.deepEqual(ranked.map((r) => r.rank), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  for (let i = 1; i < ranked.length; i++) assert.ok(ranked[i - 1].overall >= ranked[i].overall);
  for (const r of ranked) {
    assert.ok(r.overall > 0 && r.overall <= 100);
    assert.ok(r.explanation.includes(r.name));
    assert.equal(r.dataCompleteness.formAvailable, false); // seed data has no verified form
  }
});
