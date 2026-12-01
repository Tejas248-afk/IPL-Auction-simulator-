// Builds data/player-stats.json from Cricsheet-derived totals (see scripts/cricsheet-stats.py) and data/cricsheet-map.json.
// Usage: node scripts/build-player-stats.mjs <cricsheet-stats.json>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = JSON.parse(fs.readFileSync(process.argv[2] || path.join(root, 'data', 'cricsheet-stats.json')));
const map = JSON.parse(fs.readFileSync(path.join(root, 'data', 'cricsheet-map.json')));
const r2 = (x) => Math.round(x * 100) / 100;
const clamp = (v) => Math.max(1, Math.min(99, Math.round(v)));
const seasons = new Set(); Object.values(src.players).forEach((p) => Object.keys(p.seasons).forEach((s) => seasons.add(s)));
const latestSeason = [...seasons].sort().pop();
const firstSeason = [...seasons].sort()[0];

function formFor(p, role) {
  const s = p?.seasons?.[latestSeason];
  if (!s || !s.matches) return { formRating: null, recentForm: `Did not play in IPL ${latestSeason}` };
  const parts = [`IPL ${latestSeason}: ${s.matches} match${s.matches === 1 ? '' : 'es'}`];
  let bat = null; let bowl = null;
  if (s.inns > 0) {
    const sr = s.balls ? (s.runs / s.balls) * 100 : 0;
    parts.push(`${s.runs} runs${s.balls ? ` @ SR ${sr.toFixed(1)}` : ''}`);
    if (s.inns >= 3) bat = 30 + Math.min(45, (s.runs / s.inns) * 1.1) + Math.max(-15, Math.min(20, (sr - 135) * 0.35));
  }
  if (s.bballs > 0) {
    const econ = s.bruns / (s.bballs / 6); const overs = s.bballs / 6;
    parts.push(`${s.wkts} wkt${s.wkts === 1 ? '' : 's'}, econ ${econ.toFixed(2)}`);
    if (overs >= 10) bowl = 45 + Math.min(35, (s.wkts / (overs / 4)) * 28) - Math.max(-15, Math.min(25, (econ - 8.8) * 6));
  }
  let f = null;
  if (role === 'BOWLER') f = bowl ?? null;
  else if (role === 'ALL_ROUNDER') f = bat != null && bowl != null ? Math.max(bat, bowl) * 0.7 + Math.min(bat, bowl) * 0.3 : (bat ?? bowl);
  else f = bat;
  return { formRating: f == null ? null : clamp(f), recentForm: parts.join(' · ') + (f == null ? ' (too few games for a form rating)' : '') };
}

import(path.join(root, 'data', 'players.js')).then(({ PLAYERS }) => {
  const out = {};
  for (const t of PLAYERS) {
    const [name, , roleCode] = t; const role = { BAT: 'BATTER', BOWL: 'BOWLER', AR: 'ALL_ROUNDER', WK: 'WICKETKEEPER' }[roleCode];
    if (!(name in map)) continue;
    const id = map[name]; const p = id ? src.players[id] : null;
    const base = { statsSource: 'Computed from Cricsheet ball-by-ball IPL data (cricsheet.org, ODC-BY licence)', statsReferenceSeason: `IPL ${firstSeason}–${latestSeason}`, statsLastUpdated: src.latestMatchDate, statsVerified: true };
    if (!p) { out[name] = { ...base, iplMatches: 0, ...formFor(null, role), recentForm: `No IPL appearances in Cricsheet data (${firstSeason}–${latestSeason})` }; continue; }
    out[name] = {
      ...base,
      iplMatches: p.matches, iplRuns: p.runs,
      iplBattingAverage: p.outs ? r2(p.runs / p.outs) : null,
      iplStrikeRate: p.balls ? r2((p.runs / p.balls) * 100) : null,
      iplHighestScore: p.inns ? `${p.hs}${p.hsNotOut ? '*' : ''}` : null,
      iplHundreds: p.h, iplFifties: p.f, iplWickets: p.wkts,
      iplBowlingAverage: p.wkts ? r2(p.bruns / p.wkts) : null,
      iplEconomy: p.bballs ? r2(p.bruns / (p.bballs / 6)) : null,
      iplBestBowling: p.bballs ? `${Math.max(0, p.bestW)}/${p.bestW >= 0 ? p.bestR : 0}` : null,
      iplCatches: p.catches, iplStumpings: p.stumpings,
      ...formFor(p, role),
    };
  }
  fs.writeFileSync(path.join(root, 'data', 'player-stats.json'), JSON.stringify({ source: 'Cricsheet (https://cricsheet.org) – ODC-BY 1.0. Totals computed by scripts/cricsheet-stats.py; super overs excluded.', latestMatchDate: src.latestMatchDate, seasons: `${firstSeason}–${latestSeason}`, players: out }, null, 1));
  const withForm = Object.values(out).filter((x) => x.formRating != null).length;
  console.log(`Wrote stats for ${Object.keys(out).length} players (seasons ${firstSeason}–${latestSeason}, last match ${src.latestMatchDate}); ${withForm} with a ${latestSeason} form rating.`);
});
