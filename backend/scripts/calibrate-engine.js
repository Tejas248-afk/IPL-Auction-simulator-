// Simulates many AI-vs-AI matches with the squads of the most recent completed auction and compares the
// averages with real IPL 2023-26 numbers from Cricsheet (data/player-profiles.json → calibration).
// Usage: node scripts/calibrate-engine.js [matches=600]
import Database from 'better-sqlite3';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildProfiles, createMatch, simulateMatch } from '../src/season/matchEngine.js';
import { buildSide, loadProfilesData } from '../src/season/teamSetup.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const db = new Database(path.resolve(here, '../prisma/dev.db'), { readonly: true });
const N = Number(process.argv[2] || 600);
const auction = db.prepare("select id from Auction where status='COMPLETED' order by id desc limit 1").get();
if (!auction) { console.error('Need a completed auction in prisma/dev.db (run scripts/simulate.js)'); process.exit(1); }
const teams = db.prepare('select at.id, t.code, t.name, t.shortName from AuctionTeam at join Team t on t.id = at.teamId where at.auctionId = ?').all(auction.id);
const players = db.prepare('select * from Player').all();
const byId = Object.fromEntries(players.map((p) => [p.id, p]));
const squads = Object.fromEntries(teams.map((t) => [t.id, db.prepare('select playerId from SquadPlayer where auctionTeamId = ?').all(t.id).map((r) => byId[r.playerId])]));
const data = loadProfilesData();
const ctx = { players: byId, profiles: buildProfiles(players, data) };
const sides = Object.fromEntries(teams.map((t) => [t.id, { ...t, ...buildSide(squads[t.id]) }]));

const acc = { first: 0, second: 0, w1: 0, fours: 0, sixes: 0, extras: 0, inns: 0, chaseWins: 0, decided: 0, ties: 0, washouts: 0, n: 0, fullFirst: 0 };
for (let i = 0; i < N; i++) {
  const a = teams[i % teams.length]; const b = teams[(i * 7 + 3) % teams.length] === a ? teams[(i + 1) % teams.length] : teams[(i * 7 + 3) % teams.length];
  const mk = (t, key) => ({ key, atId: t.id, code: t.code, name: t.name, shortName: t.shortName, xi: sides[t.id].xi, captainId: sides[t.id].captainId, keeperId: sides[t.id].keeperId, aggression: 1 });
  const st = createMatch({ seed: 1000 + i, teams: { A: mk(a, 'A'), B: mk(b, 'B') }, venueCode: a.code, venues: data.venues });
  simulateMatch(st, ctx);
  acc.n++;
  if (st.result?.type === 'NO_RESULT') { acc.washouts++; continue; }
  if (st.innings.some((x) => x.isSuper)) acc.ties++;
  const [f, s] = st.innings;
  if (st.oversPerSide === 20) {
    acc.fullFirst++; acc.first += f.runs; acc.w1 += f.wkts; acc.second += s.runs;
    for (const inn of [f, s]) {
      acc.inns++;
      for (const bt of Object.values(inn.batters)) { acc.fours += bt.fours; acc.sixes += bt.sixes; }
      acc.extras += inn.extras.wd + inn.extras.nb + inn.extras.lb + inn.extras.b;
    }
  }
  acc.decided++; if (st.result.winnerKey === s.batKey) acc.chaseWins++;
}
const c = data.calibration || {};
const row = (k, v, t) => console.log(`${k.padEnd(22)} sim ${v.toFixed(2).padStart(7)}   real ${t != null ? String(t).padStart(6) : '   n/a'}`);
console.log(`Matches ${acc.n} (washouts ${acc.washouts}, super overs ${acc.ties})`);
row('1st innings avg', acc.first / acc.fullFirst, c.avgFirstInnings);
row('2nd innings avg', acc.second / acc.fullFirst, c.avgSecondInnings);
row('1st inns wickets', acc.w1 / acc.fullFirst, c.avgWicketsFirstInnings);
row('fours / innings', acc.fours / acc.inns, c.foursPerInnings);
row('sixes / innings', acc.sixes / acc.inns, c.sixesPerInnings);
row('extras / innings', acc.extras / acc.inns, c.extrasPerInnings);
row('chase win %', (acc.chaseWins / acc.decided) * 100, c.chaseWinPct);
