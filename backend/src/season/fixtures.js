// IPL-style league schedule, points table (with Net Run Rate) and playoff bracket. Pure functions.
import { createRng } from './rng.js';

/**
 * IPL two-group format for 10 teams (used since 2022): teams are split into two groups of five.
 * Each team plays the four others in its group twice, its "counterpart" in the other group twice and
 * the remaining four teams of the other group once → 14 matches per team, 70 league matches.
 * teams: [{ id, code }] (exactly 10). Returns { groups, matches: [{ home, away, venueCode }] } in playing order.
 */
export function generateLeagueFixtures(teams, seed) {
  if (teams.length !== 10) throw new Error('Season mode needs exactly 10 teams');
  const rng = createRng(seed);
  const shuffled = [...teams].sort(() => 0); // keep stable copy
  for (let i = shuffled.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; }
  const A = shuffled.slice(0, 5); const B = shuffled.slice(5);
  const raw = [];
  const twice = (x, y) => { raw.push({ home: x.id, away: y.id, venueCode: x.code }); raw.push({ home: y.id, away: x.id, venueCode: y.code }); };
  for (const g of [A, B]) for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) twice(g[i], g[j]);
  for (let i = 0; i < 5; i++) {
    twice(A[i], B[i]);
    // single fixtures: home against the next two counterparts, away at the other two → 7 home games each
    for (let d = 1; d <= 4; d++) {
      const b = B[(i + d) % 5];
      const [home, away] = d <= 2 ? [A[i], b] : [b, A[i]];
      raw.push({ home: home.id, away: away.id, venueCode: home.code });
    }
  }
  // Order: greedy – repeatedly take the match whose two teams have waited longest, random tie-break.
  const lastPlayed = Object.fromEntries(teams.map((t) => [t.id, -10]));
  const pool = raw.map((m) => ({ ...m, r: rng.next() }));
  const ordered = [];
  let slot = 0;
  while (pool.length) {
    let bestIdx = 0; let best = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      const m = pool[i];
      const rest = Math.min(slot - lastPlayed[m.home], slot - lastPlayed[m.away]);
      const score = Math.min(rest, 6) * 10 + (slot - lastPlayed[m.home] + slot - lastPlayed[m.away]) * 0.1 + m.r;
      if (score > best) { best = score; bestIdx = i; }
    }
    const [m] = pool.splice(bestIdx, 1);
    lastPlayed[m.home] = slot; lastPlayed[m.away] = slot; slot++;
    ordered.push({ home: m.home, away: m.away, venueCode: m.venueCode });
  }
  return { groups: { A: A.map((t) => t.id), B: B.map((t) => t.id) }, matches: ordered };
}

/** Balls used for NRR: a side bowled out is counted as having faced its full quota of overs. */
export function nrrBalls(innings, oversPerSide) {
  return innings.wkts >= 10 ? oversPerSide * 6 : innings.legal;
}

export function nrr(t) {
  if (!t.ballsFor || !t.ballsAgainst) return 0;
  return (t.runsFor / t.ballsFor) * 6 - (t.runsAgainst / t.ballsAgainst) * 6;
}

/** Points table order: points, then NRR, then wins, then fewer losses. */
export function sortTable(rows) {
  return [...rows].sort((a, b) => b.points - a.points || nrr(b) - nrr(a) || b.won - a.won || a.lost - b.lost || a.auctionTeamId - b.auctionTeamId);
}

/** Playoff fixture for a stage given the sorted table and the finished playoff fixtures. */
export function playoffPairing(stage, table, done) {
  const top = table.slice(0, 4).map((r) => r.auctionTeamId);
  const res = (s) => done.find((f) => f.stage === s);
  const loser = (f) => (f.winnerTeamId === f.homeTeamId ? f.awayTeamId : f.homeTeamId);
  switch (stage) {
    case 'QUALIFIER1': return { home: top[0], away: top[1] };
    case 'ELIMINATOR': return { home: top[2], away: top[3] };
    case 'QUALIFIER2': return { home: loser(res('QUALIFIER1')), away: res('ELIMINATOR').winnerTeamId };
    case 'FINAL': return { home: res('QUALIFIER1').winnerTeamId, away: res('QUALIFIER2').winnerTeamId };
    default: throw new Error(`Unknown stage ${stage}`);
  }
}
export const PLAYOFF_STAGES = ['QUALIFIER1', 'ELIMINATOR', 'QUALIFIER2', 'FINAL'];
export const STAGE_LABEL = { LEAGUE: 'League', QUALIFIER1: 'Qualifier 1', ELIMINATOR: 'Eliminator', QUALIFIER2: 'Qualifier 2', FINAL: 'Final' };
