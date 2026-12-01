// Ball-by-ball T20 match engine. Pure and deterministic: all randomness comes from a seeded RNG stored in the
// match state, so a match can be saved after any ball, resumed later and replayed exactly.
//
// Model for each legal ball (outcomes 0,1,2,3,4,6,W):
//   1. batter profile and bowler profile for the current phase (powerplay / middle / death), built from real
//      Cricsheet IPL ball-by-ball counts and shrunk towards the league average when a player has few balls;
//   2. combined with the odds-ratio ("log5") method:  q = p_batter * p_bowler / p_league, renormalised;
//   3. multiplied by situation modifiers: batting mode, bowling mode, pitch, weather, venue, form, training;
//   4. drawn with the seeded RNG.
// Wides / no-balls come from the bowler's real extras rate.

import { createRng } from './rng.js';

export const BAT_MODES = ['DEFEND', 'NORMAL', 'ATTACK', 'LOFT'];
export const BOWL_MODES = ['DEFEND', 'NORMAL', 'ATTACK'];
const KEYS = ['0', '1', '2', '3', '4', '6', 'W'];
const PHASES = ['pp', 'mid', 'death'];
const SHRINK = 120; // pseudo-balls of league average added to every profile
export const phaseOf = (overIdx, overs = 20) => {
  const ppEnd = Math.max(1, Math.round(overs * 0.3)); const deathStart = overs - Math.max(1, Math.round(overs * 0.25));
  return overIdx < ppEnd ? 'pp' : overIdx >= deathStart ? 'death' : 'mid';
};

// Global calibration (tuned with scripts/calibrate-engine.js against real 2023-26 IPL averages)
export const CALIBRATION = { boundary: 1.05, six: 0.9, wicket: 0.86, dot: 1.0, legBye: 0.045 };

const BAT_MODE_MULT = {
  DEFEND: { 0: 1.18, 1: 1.15, 2: 1.0, 3: 1, 4: 0.55, 6: 0.32, W: 0.58 },
  NORMAL: { 0: 1, 1: 1, 2: 1, 3: 1, 4: 1, 6: 1, W: 1 },
  ATTACK: { 0: 0.88, 1: 0.95, 2: 1.05, 3: 1, 4: 1.3, 6: 1.5, W: 1.28 },
  LOFT: { 0: 0.82, 1: 0.85, 2: 1.0, 3: 1, 4: 1.15, 6: 2.15, W: 1.6 },
};
const BOWL_MODE_MULT = {
  DEFEND: { 0: 1.05, 1: 1.12, 2: 1.0, 3: 1, 4: 0.85, 6: 0.8, W: 0.8 },
  NORMAL: { 0: 1, 1: 1, 2: 1, 3: 1, 4: 1, 6: 1, W: 1 },
  ATTACK: { 0: 1.06, 1: 0.88, 2: 1.0, 3: 1, 4: 1.15, 6: 1.12, W: 1.32 },
};
export const PITCHES = {
  FLAT: { label: 'Flat batting deck', bound: 1.12, wkt: 0.9, pace: 1, spin: 1 },
  GREEN: { label: 'Green, seaming pitch', bound: 0.94, wkt: 1.05, pace: 1.2, spin: 0.92 },
  DUSTY: { label: 'Dry, turning pitch', bound: 0.92, wkt: 1.05, pace: 0.94, spin: 1.25 },
  SLOW: { label: 'Slow, two-paced pitch', bound: 0.9, wkt: 1.0, pace: 1, spin: 1.1 },
  BALANCED: { label: 'Balanced pitch', bound: 1, wkt: 1, pace: 1, spin: 1 },
};
export const WEATHERS = {
  SUNNY: { label: 'Sunny' }, OVERCAST: { label: 'Overcast – swing for the quicks' }, DEW: { label: 'Evening dew expected' }, RAIN: { label: 'Rain around' },
};
// Home-ground character (editorial) – the run/wicket factors themselves come from Cricsheet data.
export const HOME_PITCH = { RCB: ['FLAT', 'FLAT', 'BALANCED'], MI: ['FLAT', 'BALANCED', 'GREEN'], CSK: ['DUSTY', 'SLOW', 'DUSTY'], KKR: ['BALANCED', 'FLAT', 'DUSTY'], RR: ['SLOW', 'BALANCED', 'DUSTY'], SRH: ['FLAT', 'FLAT', 'BALANCED'], DC: ['FLAT', 'BALANCED', 'SLOW'], PBKS: ['GREEN', 'BALANCED', 'FLAT'], GT: ['BALANCED', 'FLAT', 'GREEN'], LSG: ['SLOW', 'DUSTY', 'BALANCED'] };

// ---------------- profiles ----------------
function leagueProbs(league, ph) {
  const c = league[ph]; const b = c.b || 1;
  const p = {}; KEYS.forEach((k) => { p[k] = (c[k === 'W' ? 'w' : k] || 0) / b; });
  p.ro = (c.ro || 0) / b; p.wd = (c.wd || 0) / (b + (c.wd || 0)); p.nb = (c.nb || 0) / b;
  return p;
}

/** Probability table for one player and phase, shrunk to the league average; rating-based when no data. */
function profileProbs(counts, lg, rating, kind) {
  const p = {};
  const b = counts?.b || 0;
  for (const k of KEYS) {
    const c = counts ? counts[k === 'W' ? 'w' : k] || 0 : 0;
    p[k] = (c + SHRINK * lg[k]) / (b + SHRINK);
  }
  // Rating nudge (strong for players without data, mild otherwise)
  const weight = b > 300 ? 0.25 : b > 60 ? 0.5 : 1;
  const s = ((rating ?? 60) - 72) / 25 * weight; // ~ -1..+1
  if (kind === 'bat') { p['4'] *= 1 + 0.25 * s; p['6'] *= 1 + 0.35 * s; p.W *= 1 - 0.3 * s; }
  else { p.W *= 1 + 0.3 * s; p['4'] *= 1 - 0.18 * s; p['6'] *= 1 - 0.22 * s; p['0'] *= 1 + 0.08 * s; }
  for (const k of KEYS) p[k] = Math.max(p[k], 0.0005);
  if (kind === 'bowl') {
    const wd = counts?.wd || 0; const nb = counts?.nb || 0;
    p.wd = (wd + SHRINK * lg.wd) / (b + wd + SHRINK); p.nb = (nb + SHRINK * lg.nb) / (b + SHRINK);
  }
  return p;
}

/** Pre-computes per-phase probability tables for every player (call once per match/season). */
export function buildProfiles(players, profilesData) {
  const out = {};
  const lg = Object.fromEntries(PHASES.map((ph) => [ph, leagueProbs(profilesData.league, ph)]));
  for (const pl of players) {
    const prof = profilesData.players?.[pl.fullName] || {};
    out[pl.id] = {
      bat: Object.fromEntries(PHASES.map((ph) => [ph, profileProbs(prof.bat?.[ph], lg[ph], pl.battingRating, 'bat')])),
      bowl: Object.fromEntries(PHASES.map((ph) => [ph, profileProbs(prof.bowl?.[ph], lg[ph], Math.max(pl.bowlingRating, 20), 'bowl')])),
    };
  }
  return { players: out, league: lg };
}

// ---------------- match creation ----------------
/**
 * teams: { A: { key:'A', atId, code, name, shortName, xi:[playerIds in batting order], captainId, keeperId, aggression, human, userId, training, stadium }, B: {...} }
 * venueCode: franchise code of the home ground; venues: data.venues
 */
export function createMatch({ seed, teams, venueCode, venues = {}, homeKey = 'A', overs = 20, forceWeather, forcePitch }) {
  const rng = createRng(seed);
  const pitchOptions = HOME_PITCH[venueCode] || ['BALANCED'];
  const pitch = forcePitch || pitchOptions[Math.floor(rng.next() * pitchOptions.length)];
  const wr = rng.next();
  let weather = forceWeather || (wr < 0.08 ? 'RAIN' : wr < 0.28 ? 'OVERCAST' : wr < 0.55 ? 'DEW' : 'SUNNY');
  let oversPerSide = overs; let washout = false;
  if (weather === 'RAIN') {
    const r = rng.next();
    if (r < 0.15) washout = true; else oversPerSide = Math.max(5, Math.min(overs, 10 + Math.floor(rng.next() * 8)));
  }
  return {
    v: 1, seed, rng: rng.state(), status: washout ? 'DONE' : 'TOSS', venueCode, homeKey, pitch, weather, oversPerSide, maxBowlerOvers: Math.ceil(oversPerSide / 5),
    venue: venues[venueCode] || { runFactor: 1, wicketFactor: 1 },
    teams, toss: null, innings: [], current: -1, superOver: null, result: washout ? { type: 'NO_RESULT', text: 'Match abandoned without a ball bowled (rain)' } : null,
    ballNo: 0,
  };
}

// ---------------- toss ----------------
export function doToss(state, decisionFor) {
  const rng = createRng(0, state.rng);
  const winner = rng.next() < 0.5 ? 'A' : 'B';
  state.rng = rng.state();
  state.toss = { winner, decision: null };
  if (decisionFor) setTossDecision(state, decisionFor(winner));
  return winner;
}

export function aiTossDecision(state, key) {
  // Dew and rain favour chasing; dusty/slow pitches favour batting first
  let chase = 0.55;
  if (state.weather === 'DEW') chase += 0.2;
  if (state.weather === 'RAIN') chase += 0.15;
  if (state.pitch === 'DUSTY' || state.pitch === 'SLOW') chase -= 0.25;
  return chase >= 0.5 ? 'BOWL' : 'BAT';
}

export function setTossDecision(state, decision) {
  if (!state.toss || state.toss.decision) throw new Error('Toss decision not expected');
  state.toss.decision = decision;
  const w = state.toss.winner; const other = w === 'A' ? 'B' : 'A';
  const first = decision === 'BAT' ? w : other;
  startInnings(state, first, first === 'A' ? 'B' : 'A', null);
  state.status = 'LIVE';
}

function newInnings(batKey, bowlKey, target, overs, isSuper = false) {
  return {
    batKey, bowlKey, target, overs, isSuper, runs: 0, wkts: 0, legal: 0, extras: { wd: 0, nb: 0, lb: 0, b: 0 },
    batters: {}, bowlers: {}, fow: [], order: [], striker: null, nonStriker: null, nextIdx: 0,
    bowler: null, lastBowler: null, batMode: 'NORMAL', bowlMode: 'NORMAL', ballMode: null, freeHit: false,
    overRuns: 0, overWkts: 0, recentWkts: [], partnership: { runs: 0, balls: 0 }, done: false, maxWkts: isSuper ? 2 : 10,
  };
}

function startInnings(state, batKey, bowlKey, target, isSuper = false) {
  const overs = isSuper ? 1 : state.oversPerSide;
  const inn = newInnings(batKey, bowlKey, target, overs, isSuper);
  const order = isSuper ? state.superOver.order[batKey] : state.teams[batKey].xi;
  inn.order = order;
  inn.striker = order[0]; inn.nonStriker = order[1]; inn.nextIdx = 2;
  for (const id of [inn.striker, inn.nonStriker]) inn.batters[id] = blankBatter(id, inn.order.indexOf(id) + 1);
  state.innings.push(inn);
  state.current = state.innings.length - 1;
  return inn;
}
const blankBatter = (id, pos) => ({ id, pos, runs: 0, balls: 0, fours: 0, sixes: 0, out: false, how: null, bowlerId: null, fielderId: null });
const blankBowler = (id) => ({ id, legal: 0, runs: 0, wkts: 0, wd: 0, nb: 0, dots: 0, maidens: 0 });

// ---------------- decisions ----------------
export const currentInnings = (state) => state.innings[state.current];

/** Bowlers who may bowl the next over (over limit + not the previous over's bowler). */
export function eligibleBowlers(state, ctx) {
  const inn = currentInnings(state);
  const xi = inn.isSuper ? state.teams[inn.bowlKey].xi : state.teams[inn.bowlKey].xi;
  const max = inn.isSuper ? 1 : state.maxBowlerOvers;
  let list = xi.filter((id) => {
    const p = ctx.players[id]; if (!p) return false;
    const done = Math.floor((inn.bowlers[id]?.legal || 0) / 6);
    return done < max && id !== inn.lastBowler && (p.bowlingRating >= 40 || p.role === 'BOWLER' || p.role === 'ALL_ROUNDER');
  });
  if (!list.length) list = xi.filter((id) => id !== inn.lastBowler && Math.floor((inn.bowlers[id]?.legal || 0) / 6) < max);
  if (!list.length) list = xi.filter((id) => id !== inn.lastBowler);
  return list;
}

export function setBattingMode(state, mode, scope = 'over') {
  if (!BAT_MODES.includes(mode)) throw new Error('Invalid batting mode');
  const inn = currentInnings(state);
  if (scope === 'ball') inn.ballMode = mode; else { inn.batMode = mode; inn.ballMode = null; }
}

export function setBowling(state, ctx, { bowlerId, mode }) {
  const inn = currentInnings(state);
  if (mode) { if (!BOWL_MODES.includes(mode)) throw new Error('Invalid bowling mode'); inn.bowlMode = mode; }
  if (bowlerId != null) {
    if (inn.legal % 6 !== 0 && inn.bowler) throw new Error('The bowler can only be changed at the start of an over');
    if (!eligibleBowlers(state, ctx).includes(Number(bowlerId))) throw new Error('That bowler cannot bowl this over');
    inn.bowler = Number(bowlerId);
  }
}

/** AI choice of bowler for the next over. */
export function aiPickBowler(state, ctx) {
  const inn = currentInnings(state);
  const overIdx = Math.floor(inn.legal / 6);
  const ph = inn.isSuper ? 'death' : phaseOf(overIdx, inn.overs);
  const pitch = PITCHES[state.pitch];
  const max = inn.isSuper ? 1 : state.maxBowlerOvers;
  const list = eligibleBowlers(state, ctx);
  const xi = state.teams[inn.bowlKey].xi;
  const ranked = xi.map((id) => ctx.players[id]).filter((p) => p && p.bowlingRating >= 40).sort((a, b) => b.bowlingRating - a.bowlingRating);
  const top = new Set(ranked.slice(0, 2).map((p) => p.id));
  let best = null; let bestScore = -Infinity;
  for (const id of list) {
    const p = ctx.players[id];
    let s = p.bowlingRating;
    const pace = p.bowlingType === 'PACE'; const spin = p.bowlingType === 'SPIN';
    if (ph === 'pp' && pace) s += 8 * pitch.pace + (state.weather === 'OVERCAST' ? 4 : 0);
    if (ph === 'mid' && spin) s += 9 * pitch.spin;
    if (ph === 'death' && pace) s += 7;
    const used = Math.floor((inn.bowlers[id]?.legal || 0) / 6);
    // keep the two best bowlers' last overs for the death
    if (!inn.isSuper && ph !== 'death' && top.has(id) && used >= max - 2) s -= 18;
    // spread overs so the quota can always be completed
    s -= used * 1.5;
    if (s > bestScore) { bestScore = s; best = id; }
  }
  return best ?? list[0];
}

/** AI batting mode for the coming over, from match situation and team aggression. */
export function aiBattingMode(state) {
  const inn = currentInnings(state);
  const team = state.teams[inn.batKey];
  const agg = team.aggression || 1;
  const overIdx = Math.floor(inn.legal / 6); const oversLeft = inn.overs - overIdx;
  const ph = phaseOf(overIdx, inn.overs);
  const wktsInHand = inn.maxWkts - inn.wkts;
  const recentCollapse = inn.recentWkts.filter((o) => overIdx - o <= 2).length >= 2;
  if (inn.isSuper) return 'LOFT';
  if (inn.target != null) {
    const need = inn.target - inn.runs; const balls = inn.overs * 6 - inn.legal;
    const rrr = (need / Math.max(1, balls)) * 6;
    if (rrr > 13 || (oversLeft <= 2 && rrr > 9)) return 'LOFT';
    if (rrr > 10 * (2 - agg)) return 'ATTACK';
    if (recentCollapse && wktsInHand <= 5 && rrr < 9) return 'DEFEND';
    if (rrr < 7) return wktsInHand <= 3 ? 'DEFEND' : 'NORMAL';
    return 'NORMAL';
  }
  if (recentCollapse && wktsInHand <= 6 && ph !== 'death') return 'DEFEND';
  if (ph === 'pp') return wktsInHand >= 9 && agg >= 1 ? 'ATTACK' : 'NORMAL';
  if (ph === 'death') return oversLeft <= 2 && wktsInHand >= 3 ? 'LOFT' : wktsInHand >= 4 ? 'ATTACK' : 'NORMAL';
  return wktsInHand >= 8 && agg > 1.05 ? 'ATTACK' : 'NORMAL';
}

export function aiBowlingMode(state) {
  const inn = currentInnings(state);
  const overIdx = Math.floor(inn.legal / 6);
  const ph = phaseOf(overIdx, inn.overs);
  if (inn.target != null) {
    const need = inn.target - inn.runs; const balls = inn.overs * 6 - inn.legal;
    if (need / Math.max(1, balls) * 6 > 11) return 'DEFEND'; // they need to take risks – keep it tight
    if (need / Math.max(1, balls) * 6 < 7.5) return 'ATTACK';
  }
  if (ph === 'pp') return 'ATTACK';
  if (ph === 'death') return 'DEFEND';
  return 'NORMAL';
}

// ---------------- ball ----------------
function mult(p, m) { for (const k of KEYS) p[k] *= m[k] ?? 1; }

function ballProbs(state, ctx, inn, batterId, bowlerId, batMode, overIdx) {
  const ph = inn.isSuper ? 'death' : phaseOf(overIdx, inn.overs);
  const bp = ctx.profiles.players[batterId]?.bat[ph] || ctx.profiles.league[ph];
  const wp = ctx.profiles.players[bowlerId]?.bowl[ph] || ctx.profiles.league[ph];
  const lg = ctx.profiles.league[ph];
  const q = {};
  for (const k of KEYS) q[k] = (bp[k] * wp[k]) / lg[k];
  mult(q, BAT_MODE_MULT[batMode]);
  mult(q, BOWL_MODE_MULT[inn.bowlMode]);
  const pitch = PITCHES[state.pitch] || PITCHES.BALANCED;
  const bowler = ctx.players[bowlerId]; const batter = ctx.players[batterId];
  const typeF = bowler?.bowlingType === 'SPIN' ? pitch.spin : bowler?.bowlingType === 'PACE' ? pitch.pace : 1;
  q['4'] *= pitch.bound; q['6'] *= pitch.bound; q.W *= pitch.wkt * typeF;
  if (state.weather === 'OVERCAST' && bowler?.bowlingType === 'PACE' && ph === 'pp') q.W *= 1.18;
  if (state.weather === 'DEW' && state.current >= 1 && bowler?.bowlingType === 'SPIN') { q.W *= 0.85; q['4'] *= 1.08; }
  const vf = state.venue?.runFactor || 1; const wf = state.venue?.wicketFactor || 1;
  q['4'] *= vf; q['6'] *= vf * vf; q.W *= wf;
  // Form (1.0 = neutral) and career upgrades
  const bForm = ctx.form?.[batterId] ?? 1; const wForm = ctx.form?.[bowlerId] ?? 1;
  q['4'] *= bForm; q['6'] *= bForm; q.W *= 1 / bForm; q.W *= wForm;
  const batTeam = state.teams[inn.batKey]; const bowlTeam = state.teams[inn.bowlKey];
  const tBat = 1 + 0.025 * (batTeam.training || 0); const tBowl = 1 + 0.025 * (bowlTeam.training || 0);
  q['4'] *= tBat; q['6'] *= tBat; q.W *= tBowl / tBat;
  if (state.homeKey === inn.batKey) { const h = 1 + 0.015 * (1 + (batTeam.stadium || 0)); q['4'] *= h; q['6'] *= h; }
  if (state.homeKey === inn.bowlKey) q.W *= 1 + 0.015 * (1 + (bowlTeam.stadium || 0));
  if (inn.freeHit) q.W = 0.0001;
  q['4'] *= CALIBRATION.boundary; q['6'] *= CALIBRATION.six; q.W *= CALIBRATION.wicket; q['0'] *= CALIBRATION.dot;
  if (batter?.role === 'BOWLER' && batter.battingRating < 40) { q.W *= 1.25; q['6'] *= 0.7; }
  const total = KEYS.reduce((s, k) => s + q[k], 0);
  for (const k of KEYS) q[k] /= total;
  return { q, wd: wp.wd ?? lg.wd, nb: wp.nb ?? lg.nb, ro: lg.ro };
}

function pick(rng, probs) {
  let r = rng.next(); for (const k of KEYS) { r -= probs[k]; if (r <= 0) return k; }
  return '0';
}

function dismissal(rng, bowler, fielders, keeperId) {
  const spin = bowler?.bowlingType === 'SPIN';
  const r = rng.next();
  const table = spin ? [['caught', 0.56], ['bowled', 0.17], ['lbw', 0.15], ['stumped', 0.12]] : [['caught', 0.66], ['bowled', 0.18], ['lbw', 0.14], ['hit wicket', 0.02]];
  let acc = 0; let kind = 'caught';
  for (const [k, p] of table) { acc += p; if (r <= acc) { kind = k; break; } }
  let fielderId = null;
  if (kind === 'stumped') fielderId = keeperId;
  if (kind === 'caught') {
    const r2 = rng.next();
    if (r2 < 0.08) { kind = 'caught and bowled'; fielderId = bowler?.id ?? null; }
    else if (!spin && r2 < 0.38) fielderId = keeperId;
    else fielderId = fielders[Math.floor(rng.next() * fielders.length)];
  }
  return { kind, fielderId };
}

/**
 * Bowls one delivery. Decisions for AI-controlled sides are taken automatically; human sides use the
 * modes/bowler they set (a sensible AI suggestion is used if they have not chosen a bowler yet).
 * Returns a ball event for scorecards, commentary and the 2D animation.
 */
export function bowlBall(state, ctx, opts = {}) {
  if (state.status === 'TOSS') throw new Error('Toss first');
  if (state.status === 'DONE') throw new Error('Match is over');
  const inn = currentInnings(state);
  const rng = createRng(0, state.rng);
  const overIdx = Math.floor(inn.legal / 6);
  const batTeam = state.teams[inn.batKey]; const bowlTeam = state.teams[inn.bowlKey];
  const aiBat = !batTeam.human || opts.auto; const aiBowl = !bowlTeam.human || opts.auto;
  if (!inn.inOver) {
    const chosen = inn.bowler != null && inn.bowler !== inn.lastBowler && !aiBowl ? inn.bowler : null;
    inn.bowler = chosen ?? aiPickBowler(state, ctx);
    if (aiBowl) inn.bowlMode = aiBowlingMode(state);
    if (aiBat) inn.batMode = aiBattingMode(state);
    inn.inOver = true; inn.overRuns = 0; inn.overWkts = 0;
  }
  const bowlerId = inn.bowler; const batterId = inn.striker;
  const bowler = ctx.players[bowlerId];
  const batMode = inn.ballMode || inn.batMode;
  inn.bowlers[bowlerId] ||= blankBowler(bowlerId);
  const bw = inn.bowlers[bowlerId]; const bt = inn.batters[batterId];
  const { q, wd, nb } = ballProbs(state, ctx, inn, batterId, bowlerId, batMode, overIdx);
  state.ballNo += 1;
  const ev = { n: state.ballNo, inn: state.current, over: overIdx, ball: inn.legal % 6 + 1, batterId, nonStrikerId: inn.nonStriker, bowlerId, batMode, bowlMode: inn.bowlMode, runs: 0, extras: 0, outcome: null, wicket: null, freeHit: inn.freeHit, isSuper: inn.isSuper };
  const shotAngle = Math.round(rng.next() * 360); const shotDepth = rng.next();
  ev.shot = { angle: shotAngle, depth: shotDepth };

  const xr = rng.next();
  if (xr < wd) { // wide
    ev.outcome = 'WD'; ev.extras = 1; inn.runs += 1; inn.extras.wd += 1; bw.runs += 1; bw.wd += 1; inn.overRuns += 1; inn.partnership.runs += 1;
  } else {
    const isNb = xr < wd + nb;
    const o = pick(rng, q);
    let runs = o === 'W' ? 0 : Number(o);
    if (isNb) { ev.extras = 1; inn.extras.nb += 1; bw.nb += 1; }
    if (o === 'W' && !isNb && !inn.freeHit) {
      const fielders = state.teams[inn.bowlKey].xi.filter((id) => id !== bowlerId);
      const d = dismissal(rng, bowler, fielders, state.teams[inn.bowlKey].keeperId);
      ev.outcome = 'W'; ev.wicket = { ...d, playerOutId: batterId, bowlerId };
    } else {
      if (o === 'W') runs = 0; // free hit / no-ball: the would-be wicket becomes a dot
      ev.outcome = isNb ? 'NB' : String(runs);
      // leg byes / byes off a ball the batter did not score from
      if (runs === 0 && !isNb && rng.next() < CALIBRATION.legBye) {
        const lb = rng.next() < 0.1 ? 4 : 1;
        ev.legByes = lb; ev.extras += lb; inn.extras.lb += lb; ev.outcome = 'LB';
      }
    }
    ev.runs = runs;
    inn.runs += runs + ev.extras; bw.runs += runs + ev.extras - (ev.legByes || 0); inn.overRuns += runs + ev.extras; inn.partnership.runs += runs + ev.extras;
    bt.runs += runs; bt.balls += 1; inn.partnership.balls += 1;
    if (runs === 4) bt.fours += 1;
    if (runs === 6) bt.sixes += 1;
    if (!isNb) { inn.legal += 1; bw.legal += 1; if (runs === 0 && ev.outcome !== 'W') bw.dots += 1; if (ev.outcome === 'W') bw.dots += 1; }
    // Run-out off a running ball (rare)
    if (ev.outcome !== 'W' && (runs === 1 || runs === 2) && rng.next() < 0.012) {
      const outId = rng.next() < 0.5 ? inn.striker : inn.nonStriker;
      const fielders = state.teams[inn.bowlKey].xi;
      ev.wicket = { kind: 'run out', playerOutId: outId, bowlerId: null, fielderId: fielders[Math.floor(rng.next() * fielders.length)] };
      ev.outcome = 'W'; ev.runOutRuns = runs;
    }
    inn.freeHit = isNb;
    if (ev.wicket) {
      const outId = ev.wicket.playerOutId;
      const ob = inn.batters[outId];
      ob.out = true; ob.how = ev.wicket.kind; ob.bowlerId = ev.wicket.bowlerId; ob.fielderId = ev.wicket.fielderId;
      inn.wkts += 1; inn.overWkts += 1;
      if (ev.wicket.kind !== 'run out') bw.wkts += 1;
      inn.recentWkts.push(overIdx);
      inn.fow.push({ wkt: inn.wkts, runs: inn.runs, over: `${Math.floor(inn.legal / 6)}.${inn.legal % 6}`, playerId: outId });
      ev.partnership = { ...inn.partnership }; inn.partnership = { runs: 0, balls: 0 };
      // new batter
      const next = inn.order[inn.nextIdx];
      if (inn.wkts < inn.maxWkts && next != null) {
        inn.nextIdx += 1; inn.batters[next] = blankBatter(next, inn.order.indexOf(next) + 1);
        if (outId === inn.striker) inn.striker = next; else inn.nonStriker = next;
        ev.newBatterId = next;
        // odd runs completed before a run-out still rotate strike
        if (ev.wicket.kind === 'run out' && runs % 2 === 1) [inn.striker, inn.nonStriker] = [inn.nonStriker, inn.striker];
      }
      if (ev.wicket.kind === 'caught' || ev.wicket.kind === 'caught and bowled') ev.catch = true;
    } else if ((runs + (ev.legByes || 0)) % 2 === 1) {
      [inn.striker, inn.nonStriker] = [inn.nonStriker, inn.striker];
    }
    // milestones
    if (!ev.wicket || ev.wicket.playerOutId !== batterId) {
      const before = bt.runs - runs;
      if (before < 50 && bt.runs >= 50 && bt.runs < 100) ev.milestone = { type: 50, playerId: batterId };
      if (before < 100 && bt.runs >= 100) ev.milestone = { type: 100, playerId: batterId };
    }
  }
  inn.ballMode = null;
  ev.score = { runs: inn.runs, wkts: inn.wkts, legal: inn.legal, target: inn.target };

  // over end
  if (inn.legal % 6 === 0 && ev.outcome !== 'WD' && ev.outcome !== 'NB') {
    ev.overEnd = true; ev.overRuns = inn.overRuns;
    if (inn.overRuns === 0) bw.maidens += 1;
    inn.lastBowler = bowlerId; inn.bowler = null; inn.inOver = false; inn.overRuns = 0;
    [inn.striker, inn.nonStriker] = [inn.nonStriker, inn.striker];
  }
  // innings / match end
  const allOut = inn.wkts >= inn.maxWkts || (inn.wkts >= inn.order.length - 1);
  const oversDone = inn.legal >= inn.overs * 6;
  const chased = inn.target != null && inn.runs >= inn.target;
  if (allOut || oversDone || chased) {
    inn.done = true; ev.inningsEnd = true;
    endInnings(state, ctx, ev);
  }
  state.rng = rng.state();
  return ev;
}

function endInnings(state, ctx, ev) {
  const inn = currentInnings(state);
  const idx = state.current;
  if (!inn.isSuper && idx === 0) {
    const target = inn.runs + 1;
    startInnings(state, inn.bowlKey, inn.batKey, target);
    ev.target = target;
    return;
  }
  if (inn.isSuper && state.innings.filter((i) => i.isSuper).length % 2 === 1) {
    const target = inn.runs + 1;
    startInnings(state, inn.bowlKey, inn.batKey, target, true);
    ev.target = target; ev.superOverChase = true;
    return;
  }
  const first = state.innings[idx - 1]; const second = inn;
  if (second.runs > first.runs) return finish(state, ev, second.batKey, second.isSuper ? 'super over' : `${second.maxWkts - second.wkts} wicket${second.maxWkts - second.wkts === 1 ? '' : 's'}`);
  if (second.runs < first.runs) return finish(state, ev, first.batKey, first.isSuper ? 'super over' : `${first.runs - second.runs} run${first.runs - second.runs === 1 ? '' : 's'}`);
  // tie → super over (repeat up to 3 times, then boundary count)
  const supers = state.innings.filter((i) => i.isSuper).length / 2;
  if (supers >= 3) {
    const b = (k) => state.innings.filter((i) => i.batKey === k).reduce((s, i) => s + Object.values(i.batters).reduce((x, y) => x + y.fours + y.sixes, 0), 0);
    const winner = b('A') >= b('B') ? 'A' : 'B';
    return finish(state, ev, winner, 'boundary count after super overs');
  }
  state.status = 'SUPER_OVER'; ev.superOver = true;
  const order = {};
  for (const k of ['A', 'B']) order[k] = [...state.teams[k].xi].sort((a, b) => (ctx.players[b]?.battingRating || 0) - (ctx.players[a]?.battingRating || 0)).slice(0, 3);
  state.superOver = { order };
  // team batting second in the main match bats first in the super over
  const lastMain = state.innings[idx];
  startInnings(state, lastMain.batKey, lastMain.bowlKey, null, true);
  state.status = 'LIVE';
}

function finish(state, ev, winnerKey, margin) {
  state.status = 'DONE';
  state.result = { type: 'WIN', winnerKey, margin, text: `${state.teams[winnerKey].name} won by ${margin}` };
  ev.matchEnd = true; ev.result = state.result;
}

// ---------------- helpers for runners ----------------
/** Plays balls until the over ends (or the innings/match ends). */
export function playOver(state, ctx, opts = {}) {
  const events = [];
  const startInn = state.current;
  do { events.push(bowlBall(state, ctx, opts)); } while (state.status !== 'DONE' && !events[events.length - 1].overEnd && state.current === startInn);
  return events;
}

/** Plays until the current innings is complete. opts.auto: the AI captain also decides for human sides. */
export function playInnings(state, ctx, opts = { auto: true }) {
  const events = [];
  const startInn = state.current;
  let guard = 0;
  while (state.status !== 'DONE' && state.current === startInn && guard++ < 400) events.push(bowlBall(state, ctx, opts));
  return events;
}

/** Plays the rest of the match (toss included) with AI decisions everywhere. */
export function simulateMatch(state, ctx) {
  if (state.status === 'DONE') return [];
  if (state.status === 'TOSS') { if (!state.toss) doToss(state); setTossDecision(state, aiTossDecision(state, state.toss.winner)); }
  const events = [];
  let guard = 0;
  while (state.status !== 'DONE' && guard++ < 2000) events.push(bowlBall(state, ctx, { auto: true }));
  return events;
}

/** Compact public view of the match state for clients. */
export function matchView(state, ctx) {
  const inn = state.current >= 0 ? currentInnings(state) : null;
  const name = (id) => ctx.players[id]?.fullName;
  const innings = state.innings.map((i) => ({
    batKey: i.batKey, bowlKey: i.bowlKey, runs: i.runs, wkts: i.wkts, legal: i.legal, overs: i.overs, target: i.target, isSuper: i.isSuper, extras: i.extras, done: i.done,
    batters: Object.values(i.batters).sort((a, b) => a.pos - b.pos).map((b) => ({ ...b, name: name(b.id) })),
    yetToBat: i.order.slice(i.nextIdx).map((id) => ({ id, name: name(id) })),
    bowlers: Object.values(i.bowlers).map((b) => ({ ...b, name: name(b.id) })), fow: i.fow.map((f) => ({ ...f, name: name(f.playerId) })),
  }));
  let live = null;
  if (inn && state.status !== 'DONE') {
    const need = inn.target != null ? inn.target - inn.runs : null; const ballsLeft = inn.overs * 6 - inn.legal;
    live = {
      striker: inn.striker, nonStriker: inn.nonStriker, bowler: inn.bowler, lastBowler: inn.lastBowler, batMode: inn.batMode, ballMode: inn.ballMode, bowlMode: inn.bowlMode, freeHit: inn.freeHit,
      overStart: inn.legal % 6 === 0 && !inn.inOver, eligibleBowlers: eligibleBowlers(state, ctx), suggestedBowler: inn.legal % 6 === 0 && !inn.inOver ? aiPickBowler(state, ctx) : null,
      partnership: inn.partnership, need, ballsLeft, crr: inn.legal ? (inn.runs / inn.legal) * 6 : 0, rrr: need != null ? (need / Math.max(1, ballsLeft)) * 6 : null,
      aiBatMode: !state.teams[inn.batKey].human ? inn.batMode : null, aiBowlMode: !state.teams[inn.bowlKey].human ? inn.bowlMode : null,
    };
  }
  return {
    status: state.status, pitch: state.pitch, pitchLabel: PITCHES[state.pitch]?.label, weather: state.weather, weatherLabel: WEATHERS[state.weather]?.label, oversPerSide: state.oversPerSide,
    maxBowlerOvers: state.maxBowlerOvers, venueCode: state.venueCode, homeKey: state.homeKey, toss: state.toss, current: state.current, innings, live, result: state.result,
    teams: Object.fromEntries(Object.entries(state.teams).map(([k, t]) => [k, { key: k, atId: t.atId, code: t.code, name: t.name, shortName: t.shortName, primaryColor: t.primaryColor, secondaryColor: t.secondaryColor, human: !!t.human, userId: t.userId ?? null, xi: t.xi.map((id) => ({ id, name: name(id), role: ctx.players[id]?.role, bowlingType: ctx.players[id]?.bowlingType, bowlingRating: ctx.players[id]?.bowlingRating, battingRating: ctx.players[id]?.battingRating })), captainId: t.captainId, keeperId: t.keeperId }])),
  };
}
