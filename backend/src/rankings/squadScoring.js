// Transparent squad scoring + Best Playing XI generator. Pure functions, no I/O.
// Inputs are player records (with game ratings) plus purchase price. No LLM is involved in any score.
import { marketValue } from '../ai/aiManager.js';

const POS_RANK = { TOP: 0, MIDDLE: 1, FINISHER: 2, LOWER: 3 };
const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
const r1 = (x) => Math.round(x * 10) / 10;
const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
function weighted(values, weights) {
  let s = 0; let w = 0;
  weights.forEach((wt, i) => { s += (values[i] ?? 35) * wt; w += wt; });
  return s / w;
}

export const isBowlingOption = (p) => (p.bowlingRating || 0) >= 55;
export const isBattingOption = (p) => (p.battingRating || 0) >= 60;
export const arValue = (p) => ((p.battingRating || 0) + (p.bowlingRating || 0)) / 2;

export const XI_RULES = { size: 11, maxOverseas: 4, minKeepers: 1, minBowlingOptions: 5, minBatters: 6 };

export function validateXI(players, rules = XI_RULES) {
  const issues = [];
  if (players.length !== rules.size) issues.push(`Playing XI must have exactly ${rules.size} players`);
  if (players.filter((p) => p.isOverseas).length > rules.maxOverseas) issues.push(`Maximum ${rules.maxOverseas} overseas players in the XI`);
  if (players.filter((p) => p.role === 'WICKETKEEPER').length < rules.minKeepers) issues.push('At least one wicketkeeper is required');
  if (players.filter(isBowlingOption).length < rules.minBowlingOptions) issues.push(`At least ${rules.minBowlingOptions} bowling options are required`);
  if (players.filter(isBattingOption).length < rules.minBatters) issues.push(`At least ${rules.minBatters} recognised batters are required`);
  return issues;
}

/** Strength of a playing XI (0-100). */
export function xiStrength(players) {
  const bats = players.map((p) => p.battingRating || 0).sort((a, b) => b - a);
  const bat = weighted(bats, [1, 1, 1, 0.95, 0.85, 0.7, 0.5]);
  const bowlers = players.filter(isBowlingOption).sort((a, b) => b.bowlingRating - a.bowlingRating);
  const bowl = weighted(bowlers.map((p) => p.bowlingRating), [1, 1, 1, 0.95, 0.85, 0.4]);
  const top5 = bowlers.slice(0, 5);
  const pace = top5.filter((p) => p.bowlingType === 'PACE').length;
  const spin = top5.filter((p) => p.bowlingType === 'SPIN').length;
  let mix = 0; mix += pace >= 2 ? 1.5 : -3; mix += spin >= 1 ? 1.5 : -3;
  const keeper = Math.max(0, ...players.filter((p) => p.role === 'WICKETKEEPER').map((p) => p.keepingRating || 0));
  const fielding = avg(players.map((p) => p.fieldingRating || 60));
  return r1(clamp(bat * 0.44 + bowl * 0.44 + keeper * 0.06 + fielding * 0.03 + mix));
}

function* combinations(n, k, start = 0, acc = []) {
  if (acc.length === k) { yield acc; return; }
  for (let i = start; i <= n - (k - acc.length); i++) { acc.push(i); yield* combinations(n, k, i + 1, acc); acc.pop(); }
}

/** Order an XI: two openers first (prefer TOP), then by batting position, then rating. */
export function battingOrder(xi) {
  const sorted = [...xi].sort((a, b) => POS_RANK[a.battingPosition] - POS_RANK[b.battingPosition] || b.battingRating - a.battingRating);
  const tops = sorted.filter((p) => p.battingPosition === 'TOP').sort((a, b) => b.battingRating - a.battingRating);
  const openers = (tops.length >= 2 ? tops.slice(0, 2) : [...tops, ...sorted.filter((p) => !tops.includes(p)).sort((a, b) => b.battingRating - a.battingRating)].slice(0, 2));
  const rest = sorted.filter((p) => !openers.includes(p));
  // Lower order: sort by batting rating so the better batters bat higher
  const nonLower = rest.filter((p) => p.battingPosition !== 'LOWER');
  const lower = rest.filter((p) => p.battingPosition === 'LOWER').sort((a, b) => b.battingRating - a.battingRating);
  return [...openers, ...nonLower, ...lower];
}

export function pickLeaders(xi) {
  const byOverall = [...xi].sort((a, b) => b.overallRating - a.overallRating || (a.isOverseas ? 1 : -1));
  return { captainId: byOverall[0]?.id ?? null, viceCaptainId: byOverall[1]?.id ?? null };
}

/** Best possible XI under XI_RULES by exhaustive search over the squad (20C11 = 167,960 combos). */
export function generateBestXI(squad) {
  if (squad.length <= XI_RULES.size) {
    const xi = battingOrder(squad);
    return { xi, strength: xiStrength(xi), ...pickLeaders(xi), valid: validateXI(xi).length === 0 };
  }
  // Prune obviously weak players when the squad is large to keep the search fast.
  const pool = [...squad].sort((a, b) => b.overallRating - a.overallRating).slice(0, 18);
  let best = null; let bestScore = -Infinity;
  for (const idx of combinations(pool.length, XI_RULES.size)) {
    const xi = idx.map((i) => pool[i]);
    let os = 0; let wk = 0; let bo = 0; let ba = 0;
    for (const p of xi) { if (p.isOverseas) os++; if (p.role === 'WICKETKEEPER') wk++; if (isBowlingOption(p)) bo++; if (isBattingOption(p)) ba++; }
    if (os > XI_RULES.maxOverseas || wk < 1 || bo < XI_RULES.minBowlingOptions || ba < XI_RULES.minBatters) continue;
    const s = xiStrength(xi);
    if (s > bestScore) { bestScore = s; best = xi; }
  }
  if (!best) { // relax constraints if the squad cannot satisfy them
    const xi = battingOrder(pool.slice(0, 11));
    return { xi, strength: xiStrength(xi), ...pickLeaders(xi), valid: false };
  }
  const xi = battingOrder(best);
  return { xi, strength: bestScore, ...pickLeaders(xi), valid: true };
}

/**
 * Score one squad. squad: players with { price }. Returns category scores (0-100) and diagnostics.
 */
export function scoreSquad(squad, weights, cfg = { squadSize: 20, overseasLimit: 8 }) {
  const best = generateBestXI(squad);
  const xi = best.xi;
  const notes = [];

  // ---- Batting: XI batting + top/middle/finishing coverage
  const byPos = (pos) => squad.filter((p) => p.battingPosition === pos).map((p) => p.battingRating).sort((a, b) => b - a);
  const top = weighted(byPos('TOP'), [1, 1, 0.8]);
  const middle = weighted(byPos('MIDDLE'), [1, 1, 0.6]);
  const finish = weighted(byPos('FINISHER'), [1, 0.7]);
  const xiBat = weighted(xi.map((p) => p.battingRating).sort((a, b) => b - a), [1, 1, 1, 0.95, 0.85, 0.7, 0.5]);
  const batting = clamp(xiBat * 0.6 + avg([top, middle, finish]) * 0.4);

  // ---- Bowling: XI attack + pace/spin quality + depth
  const opts = squad.filter(isBowlingOption);
  const paceR = opts.filter((p) => p.bowlingType === 'PACE').map((p) => p.bowlingRating).sort((a, b) => b - a);
  const spinR = opts.filter((p) => p.bowlingType === 'SPIN').map((p) => p.bowlingRating).sort((a, b) => b - a);
  const xiBowl = weighted(xi.filter(isBowlingOption).map((p) => p.bowlingRating).sort((a, b) => b - a), [1, 1, 1, 0.95, 0.85]);
  const depth = clamp((opts.filter((p) => p.bowlingRating >= 65).length / 8) * 100);
  const bowling = clamp(xiBowl * 0.5 + weighted(paceR, [1, 1, 0.8]) * 0.2 + weighted(spinR, [1, 0.7]) * 0.15 + depth * 0.15);
  if (spinR.filter((r) => r >= 65).length < 2) notes.push({ type: 'weak', text: `Thin spin attack (${spinR.filter((r) => r >= 65).length} quality spinner${spinR.filter((r) => r >= 65).length === 1 ? '' : 's'})` });
  if (paceR.filter((r) => r >= 70).length < 3) notes.push({ type: 'weak', text: 'Limited quality pace options' });

  // ---- All-rounders
  const ars = squad.filter((p) => p.role === 'ALL_ROUNDER').map(arValue).sort((a, b) => b - a);
  const allRounder = clamp(weighted(ars, [1, 0.9, 0.7]) * 1.15);

  // ---- Wicketkeeping
  const wks = squad.filter((p) => p.role === 'WICKETKEEPER').map((p) => p.keepingRating * 0.55 + p.battingRating * 0.45).sort((a, b) => b - a);
  const wicketkeeping = clamp((wks[0] ?? 0) * 0.85 + (wks[1] ?? 30) * 0.15);
  if (wks.length < 2) notes.push({ type: 'weak', text: 'No backup wicketkeeper' });

  // ---- Form (only from verified/entered form ratings)
  const formVals = xi.map((p) => p.formRating).filter((v) => v != null);
  const formAvailable = formVals.length > 0;
  const form = formAvailable ? clamp(avg(formVals)) : 50;

  // ---- Balance
  let balance = 100;
  const counts = { BATTER: 0, BOWLER: 0, ALL_ROUNDER: 0, WICKETKEEPER: 0 };
  squad.forEach((p) => { counts[p.role] += 1; });
  const k = cfg.squadSize / 20;
  const want = { BATTER: 5 * k, BOWLER: 6 * k, ALL_ROUNDER: 3 * k, WICKETKEEPER: 2 * k };
  const ideal = { BATTER: 6 * k, BOWLER: 7 * k, ALL_ROUNDER: 5 * k, WICKETKEEPER: 2 * k };
  for (const r of Object.keys(want)) {
    balance -= Math.max(0, Math.round(want[r]) - counts[r]) * 6; // below minimum composition
    balance -= Math.max(0, counts[r] - Math.round(ideal[r] + 3 * k)) * 3; // over-stacked role
    balance -= Math.max(0, Math.round(ideal[r]) - counts[r]) * 2; // short of ideal
  }
  // Backups: a bench player who can cover each XI role
  const benchPool = squad.filter((p) => !best.xi.includes(p));
  if (!benchPool.some((p) => p.battingRating >= 65)) { balance -= 5; notes.push({ type: 'weak', text: 'No quality batting backup on the bench' }); }
  if (!benchPool.some((p) => p.bowlingRating >= 65)) { balance -= 5; notes.push({ type: 'weak', text: 'No quality bowling backup on the bench' }); }
  const leftArm = opts.filter((p) => /Left-arm|left-arm/.test(p.bowlingStyle || '') && p.bowlingRating >= 65).length;
  if (!leftArm) balance -= 4;
  const xiIndianQuality = avg(best.xi.filter((p) => !p.isOverseas).map((p) => p.overallRating));
  balance -= Math.max(0, 78 - xiIndianQuality) * 0.8; // weak Indian core
  if (paceR.length < 4) balance -= 6;
  if (spinR.length < 2) balance -= 6;
  const xiOverseas = xi.filter((p) => p.isOverseas).length;
  if (xiOverseas < 4) { balance -= (4 - xiOverseas) * 4; notes.push({ type: 'weak', text: `Only ${xiOverseas} overseas player${xiOverseas === 1 ? '' : 's'} in the best XI` }); }
  if (!best.valid) { balance -= 20; notes.push({ type: 'weak', text: 'Squad cannot field a fully valid XI' }); }
  balance = clamp(balance);

  // ---- Bench
  const xiIds = new Set(xi.map((p) => p.id));
  const bench = clamp(weighted(squad.filter((p) => !xiIds.has(p.id)).map((p) => p.overallRating).sort((a, b) => b - a), [1, 0.9, 0.8, 0.7, 0.6]));

  const scores = { batting, bowling, allRounder, wicketkeeping, form, balance, bench };
  const totalW = Object.values(weights).reduce((s, x) => s + x, 0) || 100;
  const overall = Object.keys(scores).reduce((s, key) => s + scores[key] * (weights[key] || 0), 0) / totalW;

  if (top >= 85) notes.push({ type: 'strong', text: 'Elite top order' });
  if (finish >= 80) notes.push({ type: 'strong', text: 'Strong finishing power' });
  if (paceR.filter((r) => r >= 80).length >= 3) notes.push({ type: 'strong', text: 'Deep, high-quality pace attack' });
  if (spinR.filter((r) => r >= 80).length >= 2) notes.push({ type: 'strong', text: 'Match-winning spin pair' });
  if (ars.filter((v) => v >= 70).length >= 3) notes.push({ type: 'strong', text: 'Several genuine all-rounders' });

  const verified = squad.filter((p) => p.statsVerified).length;
  return {
    overall: r1(overall),
    scores: Object.fromEntries(Object.entries(scores).map(([key, v]) => [key, r1(v)])),
    sub: { topOrder: r1(top), middleOrder: r1(middle), finishing: r1(finish), paceQuality: r1(weighted(paceR, [1, 1, 0.8])), spinQuality: r1(weighted(spinR, [1, 0.7])), bowlingDepth: r1(depth), xiStrength: best.strength },
    notes,
    bestXI: best,
    dataCompleteness: { verifiedStatsPlayers: verified, totalPlayers: squad.length, formAvailable },
  };
}

const LABELS = { batting: 'Batting', bowling: 'Bowling', allRounder: 'All-rounders', wicketkeeping: 'Wicketkeeping', form: 'Recent form', balance: 'Squad balance', bench: 'Bench strength' };

/** Rank all teams and build strengths/weaknesses + plain-English explanation (template-based "AI explanation layer"). */
export function rankTeams(teams, weights, cfg) {
  const scored = teams.map((t) => ({ ...t, result: scoreSquad(t.squad, weights, cfg) }));
  const keys = Object.keys(LABELS);
  const league = Object.fromEntries(keys.map((k2) => [k2, avg(scored.map((s) => s.result.scores[k2]))]));
  scored.sort((a, b) => b.result.overall - a.result.overall || b.result.scores.batting + b.result.scores.bowling - (a.result.scores.batting + a.result.scores.bowling));

  return scored.map((t, i) => {
    const { scores } = t.result;
    const diffs = keys.filter((k2) => k2 !== 'form' || t.result.dataCompleteness.formAvailable).map((k2) => ({ k: k2, d: scores[k2] - league[k2] }));
    diffs.sort((a, b) => b.d - a.d);
    const strengths = [...diffs.filter((x) => x.d > 1).slice(0, 2).map((x) => `${LABELS[x.k]} (${scores[x.k]} vs league avg ${r1(league[x.k])})`), ...t.result.notes.filter((n) => n.type === 'strong').map((n) => n.text)].slice(0, 4);
    const weaknesses = [...diffs.filter((x) => x.d < -1).slice(-2).reverse().map((x) => `${LABELS[x.k]} (${scores[x.k]} vs league avg ${r1(league[x.k])})`), ...t.result.notes.filter((n) => n.type === 'weak').map((n) => n.text)].slice(0, 4);
    if (!strengths.length) strengths.push('No category clearly above the league average');
    if (!weaknesses.length) weaknesses.push('No category clearly below the league average');

    const priced = t.squad.filter((p) => p.price > 0);
    const mostExpensive = [...priced].sort((a, b) => b.price - a.price)[0] || null;
    const bestValue = [...priced].sort((a, b) => marketValue(b.overallRating) / b.price - marketValue(a.overallRating) / a.price)[0] || null;
    const best = t.result.bestXI;
    const cap = best.xi.find((p) => p.id === best.captainId);
    const rankWord = ['first', 'second', 'third'][i] || `${i + 1}th`;
    const top2 = diffs.slice(0, 2).map((x) => LABELS[x.k].toLowerCase());
    const low = diffs[diffs.length - 1];
    const explanation = `${t.name} finish ${rankWord} with an overall squad rating of ${t.result.overall}/100. `
      + `Their best XI rates ${best.strength}/100${cap ? `, led by ${cap.fullName}` : ''}. `
      + `They are strongest in ${top2.join(' and ')} relative to the other nine squads`
      + (low && low.d < -1 ? `, while ${LABELS[low.k].toLowerCase()} (${scores[low.k]}) is the main area holding them back.` : '.')
      + (t.result.dataCompleteness.formAvailable ? '' : ' Recent-form data is not available for this squad, so a neutral form score of 50 was used for every team.')
      + ` Scores are calculated from game ratings; ${t.result.dataCompleteness.verifiedStatsPlayers}/${t.result.dataCompleteness.totalPlayers} players have verified statistics on file.`;

    return {
      auctionTeamId: t.auctionTeamId, name: t.name, rank: i + 1, overall: t.result.overall, scores: t.result.scores,
      sub: t.result.sub, strengths, weaknesses, explanation, bestXI: best,
      mostExpensive: mostExpensive ? { id: mostExpensive.id, price: mostExpensive.price } : null,
      bestValue: bestValue ? { id: bestValue.id, price: bestValue.price } : null,
      dataCompleteness: t.result.dataCompleteness, leagueAverage: Object.fromEntries(Object.entries(league).map(([k2, v]) => [k2, r1(v)])),
    };
  });
}
