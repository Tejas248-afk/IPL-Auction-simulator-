// Unit tests for the ball-by-ball match engine, fixtures and season rules (no database).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProfiles, createMatch, doToss, setTossDecision, bowlBall, playOver, playInnings, simulateMatch, matchView,
  setBattingMode, setBowling, eligibleBowlers, currentInnings,
} from '../src/season/matchEngine.js';
import { loadProfilesData } from '../src/season/teamSetup.js';
import { generateLeagueFixtures, sortTable, nrr, playoffPairing } from '../src/season/fixtures.js';
import { impactPoints, nextForm, levelOf } from '../src/season/career.js';
import { computeAwards } from '../src/season/awards.js';
import { PLAYERS } from '../data/players.js';
import { playerFromTuple } from '../src/utils/playerUtils.js';

// Build a player table from the real seed list (ids 1..n), like the database does.
const players = PLAYERS.map((t, i) => ({ id: i + 1, ...playerFromTuple(t) }));
const byId = Object.fromEntries(players.map((p) => [p.id, p]));
const data = loadProfilesData();
const ctx = { players: byId, profiles: buildProfiles(players, data) };
const bats = players.filter((p) => p.battingRating >= 70).slice(0, 14);
const bowls = players.filter((p) => p.bowlingRating >= 75).slice(0, 10);
const side = (key, off) => ({ key, name: `Team ${key}`, shortName: key, xi: [...bats.slice(off, off + 6), ...bowls.slice(off, off + 5)].map((p) => p.id), keeperId: bats[off].id, aggression: 1 });
const newMatch = (seed, extra = {}) => createMatch({ seed, teams: { A: side('A', 0), B: side('B', 5) }, venueCode: 'MI', venues: data.venues, forceWeather: 'SUNNY', ...extra });

test('engine: the player pool has profiles built from real data', () => {
  assert.ok(Object.keys(data.players).length > 150, 'Cricsheet profiles loaded');
  assert.ok(data.calibration.avgFirstInnings > 150);
});

test('engine: same seed → identical match (deterministic and resumable)', () => {
  const a = newMatch(42); simulateMatch(a, ctx);
  const b = newMatch(42); simulateMatch(b, ctx);
  assert.deepEqual(a.result, b.result);
  assert.equal(a.innings[0].runs, b.innings[0].runs);
  // Resume from JSON half-way gives the same result as an uninterrupted match
  const c = newMatch(42); doToss(c); if (!c.toss.decision) setTossDecision(c, 'BOWL');
  const d = newMatch(42); doToss(d); if (!d.toss.decision) setTossDecision(d, 'BOWL');
  for (let i = 0; i < 70; i++) bowlBall(c, ctx, { auto: true });
  const saved = JSON.parse(JSON.stringify(c));
  for (let i = 0; i < 70; i++) bowlBall(d, ctx, { auto: true });
  while (saved.status !== 'DONE') bowlBall(saved, ctx, { auto: true });
  while (d.status !== 'DONE') bowlBall(d, ctx, { auto: true });
  assert.deepEqual(saved.result, d.result);
});

test('engine: cricket laws – overs, bowler quota, no consecutive overs, all out / target', () => {
  for (let seed = 1; seed <= 150; seed++) {
    const st = newMatch(seed); simulateMatch(st, ctx);
    assert.equal(st.status, 'DONE');
    for (const inn of st.innings) {
      assert.ok(inn.legal <= inn.overs * 6, 'never more than the allotted overs');
      assert.ok(inn.wkts <= inn.maxWkts);
      const maxBalls = (inn.isSuper ? 1 : st.maxBowlerOvers) * 6;
      for (const b of Object.values(inn.bowlers)) assert.ok(b.legal <= maxBalls, 'bowler quota');
      const batRuns = Object.values(inn.batters).reduce((s, b) => s + b.runs, 0);
      const ex = inn.extras.wd + inn.extras.nb + inn.extras.lb + inn.extras.b;
      assert.equal(batRuns + ex, inn.runs, 'runs add up');
      if (inn.target != null && inn.runs >= inn.target) assert.ok(inn.done);
    }
    const [f, s] = st.innings;
    if (st.result.type === 'WIN' && !st.innings.some((i) => i.isSuper)) {
      assert.equal(st.result.winnerKey, s.runs > f.runs ? s.batKey : f.batKey);
    }
  }
});

test('engine: no bowler bowls two overs in a row', () => {
  const st = newMatch(7); doToss(st); if (!st.toss.decision) setTossDecision(st, 'BAT');
  let last = null;
  while (st.status !== 'DONE' && st.current === 0) {
    const evs = playOver(st, ctx, { auto: true });
    const bowler = evs[0].bowlerId;
    if (evs[evs.length - 1].overEnd) { assert.notEqual(bowler, last); last = bowler; }
  }
});

test('engine: human decisions – modes and bowler choice are respected and validated', () => {
  const st = newMatch(9); st.teams.A.human = true; st.teams.A.userId = 1;
  doToss(st); if (!st.toss.decision) setTossDecision(st, 'BOWL');
  const inn = currentInnings(st);
  if (inn.bowlKey === 'A') {
    const options = eligibleBowlers(st, ctx);
    setBowling(st, ctx, { bowlerId: options[1], mode: 'ATTACK' });
    const ev = bowlBall(st, ctx);
    assert.equal(ev.bowlerId, options[1]);
    assert.equal(ev.bowlMode, 'ATTACK');
    assert.throws(() => setBowling(st, ctx, { bowlerId: options[0] }), /start of an over/);
  } else {
    setBattingMode(st, 'LOFT');
    const ev = bowlBall(st, ctx);
    assert.equal(ev.batMode, 'LOFT');
    setBattingMode(st, 'DEFEND', 'ball');
    assert.equal(bowlBall(st, ctx).batMode, 'DEFEND');
  }
  assert.throws(() => setBattingMode(st, 'YOLO'), /Invalid/);
});

test('engine: attacking modes score faster but lose more wickets than defending', () => {
  const run = (mode) => {
    let runs = 0; let wkts = 0; let balls = 0;
    for (let seed = 1; seed <= 120; seed++) {
      const st = newMatch(seed); st.teams.A.human = true; st.teams.B.human = true;
      doToss(st); if (!st.toss.decision) setTossDecision(st, 'BAT');
      for (let i = 0; i < 60 && st.current === 0; i++) { setBattingMode(st, mode, 'ball'); bowlBall(st, ctx); }
      const inn = st.innings[0]; runs += inn.runs; wkts += inn.wkts; balls += inn.legal;
    }
    return { rr: (runs / balls) * 6, wpb: wkts / balls };
  };
  const def = run('DEFEND'); const att = run('LOFT');
  assert.ok(att.rr > def.rr + 1, `loft run rate ${att.rr} > defend ${def.rr}`);
  assert.ok(att.wpb > def.wpb, 'loft loses wickets faster');
});

test('engine: calibrated against real IPL averages (first innings ~185-190)', () => {
  let total = 0; let n = 0; let sixes = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const st = newMatch(seed); simulateMatch(st, ctx);
    total += st.innings[0].runs; n++;
    sixes += Object.values(st.innings[0].batters).reduce((s, b) => s + b.sixes, 0);
  }
  const avg = total / n;
  assert.ok(avg > 150 && avg < 220, `average first innings ${avg}`);
  assert.ok(sixes / n > 4 && sixes / n < 16, 'sixes per innings in a realistic range');
});

test('engine: rain can shorten or wash out a match; ties go to a super over', () => {
  const short = newMatch(3, { forceWeather: 'RAIN' });
  assert.ok(short.oversPerSide <= 20);
  if (short.status !== 'DONE') { simulateMatch(short, ctx); assert.ok(short.innings[0].legal <= short.oversPerSide * 6); }
  let tie = null;
  for (let seed = 1; seed < 4000 && !tie; seed++) { const st = newMatch(seed); simulateMatch(st, ctx); if (st.innings.some((i) => i.isSuper)) tie = st; }
  assert.ok(tie, 'found a tied match');
  const sup = tie.innings.filter((i) => i.isSuper);
  assert.ok(sup.length >= 2 && sup.every((i) => i.legal <= 6 && i.wkts <= 2));
  assert.equal(tie.result.type, 'WIN');
  const view = matchView(tie, ctx);
  assert.equal(view.innings.length, tie.innings.length);
});

test('engine: playInnings stops at the innings break', () => {
  const st = newMatch(11); doToss(st); if (!st.toss.decision) setTossDecision(st, 'BAT');
  playInnings(st, ctx);
  assert.equal(st.current, 1);
  assert.ok(st.innings[1].target === st.innings[0].runs + 1);
});

test('fixtures: IPL two-group format – 70 matches, 14 per team, 7 at home', () => {
  const teams = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, code: `T${i}` }));
  const { matches, groups } = generateLeagueFixtures(teams, 99);
  assert.equal(matches.length, 70);
  for (const t of teams) {
    assert.equal(matches.filter((m) => m.home === t.id || m.away === t.id).length, 14);
    assert.equal(matches.filter((m) => m.home === t.id).length, 7);
  }
  // same-group opponents met twice
  const a = groups.A;
  assert.equal(matches.filter((m) => (m.home === a[0] && m.away === a[1]) || (m.home === a[1] && m.away === a[0])).length, 2);
  // nobody plays twice in a row
  for (let i = 1; i < matches.length; i++) {
    const p = new Set([matches[i - 1].home, matches[i - 1].away]);
    assert.ok(!p.has(matches[i].home) && !p.has(matches[i].away), `back-to-back at ${i}`);
  }
});

test('table: points then net run rate; playoff bracket', () => {
  const rows = [
    { auctionTeamId: 1, points: 16, won: 8, lost: 6, runsFor: 2400, ballsFor: 1600, runsAgainst: 2300, ballsAgainst: 1650 },
    { auctionTeamId: 2, points: 16, won: 8, lost: 6, runsFor: 2500, ballsFor: 1600, runsAgainst: 2300, ballsAgainst: 1650 },
    { auctionTeamId: 3, points: 18, won: 9, lost: 5, runsFor: 2000, ballsFor: 1600, runsAgainst: 2300, ballsAgainst: 1600 },
    { auctionTeamId: 4, points: 14, won: 7, lost: 7, runsFor: 2000, ballsFor: 1600, runsAgainst: 2000, ballsAgainst: 1600 },
  ];
  const t = sortTable(rows);
  assert.deepEqual(t.map((r) => r.auctionTeamId), [3, 2, 1, 4]);
  assert.ok(nrr(rows[1]) > nrr(rows[0]));
  assert.deepEqual(playoffPairing('QUALIFIER1', t, []), { home: 3, away: 2 });
  assert.deepEqual(playoffPairing('ELIMINATOR', t, []), { home: 1, away: 4 });
  const done = [{ stage: 'QUALIFIER1', homeTeamId: 3, awayTeamId: 2, winnerTeamId: 2 }, { stage: 'ELIMINATOR', homeTeamId: 1, awayTeamId: 4, winnerTeamId: 4 }];
  assert.deepEqual(playoffPairing('QUALIFIER2', t, done), { home: 3, away: 4 });
});

test('career: impact points, form and levels', () => {
  const big = impactPoints({ runs: 85, balls: 45, fours: 8, sixes: 5, batted: true, out: true, wickets: 0, dots: 0, maidens: 0, bowlBalls: 0, runsConceded: 0, catches: 1, stumpings: 0, runOuts: 0 });
  const quiet = impactPoints({ runs: 4, balls: 9, fours: 0, sixes: 0, batted: true, out: true, wickets: 0, dots: 0, maidens: 0, bowlBalls: 0, runsConceded: 0, catches: 0, stumpings: 0, runOuts: 0 });
  assert.ok(big > 100 && quiet < 10);
  assert.ok(nextForm(1, big, true) > 1 && nextForm(1, quiet, true) < 1);
  assert.equal(levelOf(0), 1); assert.equal(levelOf(800), 3);
  const awards = computeAwards([{ playerId: 1, auctionTeamId: 1, matches: 10, runs: 500, balls: 350, sixes: 20, fours: 40, bowlBalls: 0, runsConceded: 0, wickets: 0, points: 900 }, { playerId: 2, auctionTeamId: 2, matches: 10, runs: 50, balls: 40, sixes: 1, fours: 3, bowlBalls: 240, runsConceded: 300, wickets: 20, points: 700 }], byId, { 1: 1500, 2: 200 });
  assert.equal(awards.orangeCap.playerId, 1);
  assert.equal(awards.purpleCap.playerId, 2);
  assert.equal(awards.bestBuy.playerId, 2);
});
