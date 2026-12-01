// Season mode: league + playoffs played with the squads built in an auction.
// All state lives in SQLite; a live match's engine state is stored on its Fixture after every action,
// so a match can be resumed after a reload or a server restart. Work on one season is serialised.
import { prisma } from '../config/db.js';
import { AppError } from '../utils/errors.js';
import {
  buildProfiles, createMatch, doToss, setTossDecision, aiTossDecision, bowlBall, playOver, playInnings, simulateMatch,
  matchView, setBattingMode, setBowling, currentInnings, BAT_MODES, BOWL_MODES,
} from './matchEngine.js';
import { buildSide, loadProfilesData } from './teamSetup.js';
import { generateLeagueFixtures, nrrBalls, nrr, sortTable, playoffPairing, STAGE_LABEL } from './fixtures.js';
import {
  impactPoints, nextForm, INJURIES, REWARDS, XP, REP, levelOf, LEVEL_TITLES, sponsorOffers, sponsorGoalMet,
  upgradeCost, upgradeMinManagerLevel, MAX_FACILITY, FACILITIES, LEVELS,
} from './career.js';
import { computeAwards } from './awards.js';
import { createRng } from './rng.js';
import { validateXI } from '../rankings/squadScoring.js';

const parse = (s, f = null) => { try { return s ? JSON.parse(s) : f; } catch { return f; } };
const LEAGUE_MATCHES = 70;

// ---------------- emit hook (set by socket layer) ----------------
let emitter = () => {};
export const setSeasonEmitter = (fn) => { emitter = fn; };
export const seasonRoom = (id) => `season:${id}`;

// ---------------- per-season lock ----------------
const locks = new Map();
function withLock(seasonId, fn) {
  const prev = locks.get(seasonId) || Promise.resolve();
  const run = prev.then(fn);
  const tail = run.then(() => {}, () => {});
  locks.set(seasonId, tail);
  tail.then(() => { if (locks.get(seasonId) === tail) locks.delete(seasonId); });
  return run;
}

// ---------------- shared player data ----------------
let playerCache = null;
async function playerData() {
  if (playerCache && Date.now() - playerCache.at < 60_000) return playerCache;
  const players = await prisma.player.findMany();
  const byId = Object.fromEntries(players.map((p) => [p.id, p]));
  const data = loadProfilesData();
  playerCache = { at: Date.now(), byId, data, profiles: buildProfiles(players, data) };
  return playerCache;
}
export const resetSeasonCaches = () => { playerCache = null; };

// ---------------- career ----------------
export async function getCareer(userId, tx = prisma) {
  const c = await tx.managerCareer.findUnique({ where: { userId } });
  return c || tx.managerCareer.create({ data: { userId } });
}
export function careerDto(c) {
  const level = levelOf(c.xp);
  return {
    coins: c.coins, xp: c.xp, level, title: LEVEL_TITLES[level - 1], nextLevelXp: LEVELS[level] ?? null, levelFloorXp: LEVELS[level - 1],
    reputation: c.reputation, trainingLevel: c.trainingLevel, stadiumLevel: c.stadiumLevel, matches: c.matches, wins: c.wins,
    seasons: c.seasons, titles: c.titles, playoffs: c.playoffs, history: parse(c.history, []),
    upgrades: Object.fromEntries(Object.entries(FACILITIES).map(([k, f]) => {
      const lvl = k === 'training' ? c.trainingLevel : c.stadiumLevel;
      return [k, { ...f, level: lvl, max: MAX_FACILITY, cost: lvl < MAX_FACILITY ? upgradeCost(lvl) : null, minManagerLevel: lvl < MAX_FACILITY ? upgradeMinManagerLevel(lvl) : null }];
    })),
  };
}

export async function upgradeFacility(userId, kind) {
  if (!FACILITIES[kind]) throw new AppError(400, 'Unknown facility');
  const field = kind === 'training' ? 'trainingLevel' : 'stadiumLevel';
  return prisma.$transaction(async (tx) => {
    const c = await getCareer(userId, tx);
    const lvl = c[field];
    if (lvl >= MAX_FACILITY) throw new AppError(409, 'Already at the maximum level');
    const cost = upgradeCost(lvl); const need = upgradeMinManagerLevel(lvl);
    if (levelOf(c.xp) < need) throw new AppError(409, `Reach manager level ${need} to unlock this upgrade`);
    if (c.coins < cost) throw new AppError(409, `Not enough coins – you need ${cost}`);
    const updated = await tx.managerCareer.update({ where: { id: c.id }, data: { coins: { decrement: cost }, [field]: { increment: 1 } } });
    return careerDto(updated);
  });
}

// ---------------- loading ----------------
async function loadSeasonFull(seasonId) {
  const season = await prisma.season.findUnique({
    where: { id: seasonId },
    include: { auction: { include: { teams: { include: { team: true, user: { select: { id: true, username: true } }, squad: { select: { playerId: true, price: true } } } } } }, teams: true },
  });
  if (!season) throw new AppError(404, 'Season not found');
  return season;
}

/** Access check: the user must play in the auction (or be an admin). Returns their AuctionTeam (or null). */
async function access(season, user) {
  const mine = season.auction.teams.find((t) => t.userId === user.id && t.isHuman) || null;
  if (!mine && season.auction.userId !== user.id && user.role !== 'ADMIN') throw new AppError(403, 'You are not part of this season');
  return mine;
}
const isHost = (season, user) => season.auction.userId === user.id || user.role === 'ADMIN';

// ---------------- create ----------------
export async function createSeason(auctionId, user) {
  const auction = await prisma.auction.findUnique({ where: { id: auctionId }, include: { teams: { include: { team: true, squad: true } } } });
  if (!auction) throw new AppError(404, 'Auction not found');
  const member = auction.userId === user.id || auction.teams.some((t) => t.userId === user.id);
  if (!member) throw new AppError(403, 'You are not part of this auction');
  if (auction.status !== 'COMPLETED') throw new AppError(409, 'Finish the auction first – the season uses the final squads');
  const active = await prisma.season.findFirst({ where: { auctionId, status: { not: 'COMPLETED' } } });
  if (active) return { seasonId: active.id, existing: true };
  if (auction.userId !== user.id && user.role !== 'ADMIN') throw new AppError(403, 'Only the host can start a season');
  if (auction.teams.length !== 10) throw new AppError(409, 'Season mode needs 10 teams');
  for (const t of auction.teams) if (t.squad.length < 11) throw new AppError(409, `${t.team.shortName} has fewer than 11 players`);
  const previous = await prisma.season.count({ where: { auctionId } });
  const seed = (auctionId * 7919 + previous * 104729 + Date.now()) % 2147483647;
  const { groups, matches } = generateLeagueFixtures(auction.teams.map((t) => ({ id: t.id, code: t.team.code })), seed);
  const season = await prisma.$transaction(async (tx) => {
    const s = await tx.season.create({ data: { auctionId, seed } });
    await tx.seasonTeam.createMany({ data: auction.teams.map((t) => ({ seasonId: s.id, auctionTeamId: t.id, group: groups.A.includes(t.id) ? 'A' : 'B' })) });
    await tx.fixture.createMany({ data: matches.map((m, i) => ({ seasonId: s.id, matchNo: i + 1, homeTeamId: m.home, awayTeamId: m.away, venueCode: m.venueCode })) });
    await tx.seasonPlayer.createMany({ data: auction.teams.flatMap((t) => t.squad.map((sp) => ({ seasonId: s.id, playerId: sp.playerId, auctionTeamId: t.id }))) });
    for (const t of auction.teams) if (t.isHuman && t.userId) await getCareer(t.userId, tx);
    return s;
  }, { timeout: 20000 });
  return { seasonId: season.id, existing: false };
}

export async function listSeasons(auctionId, user) {
  const a = await prisma.auction.findUnique({ where: { id: auctionId }, select: { userId: true, teams: { select: { userId: true } } } });
  if (!a) throw new AppError(404, 'Auction not found');
  if (a.userId !== user.id && user.role !== 'ADMIN' && !a.teams.some((t) => t.userId === user.id)) throw new AppError(403, 'You are not part of this auction');
  return prisma.season.findMany({ where: { auctionId }, orderBy: { id: 'desc' }, select: { id: true, status: true, nextMatchNo: true, championTeamId: true, createdAt: true } });
}

// ---------------- views ----------------
function teamInfo(at) {
  return { auctionTeamId: at.id, code: at.team.code, name: at.team.name, shortName: at.team.shortName, primaryColor: at.team.primaryColor, secondaryColor: at.team.secondaryColor, human: at.isHuman && !!at.userId, userId: at.userId, username: at.user?.username ?? null };
}

export async function seasonView(seasonId, user) {
  const season = await loadSeasonFull(seasonId);
  const mine = await access(season, user);
  const teams = Object.fromEntries(season.auction.teams.map((at) => [at.id, teamInfo(at)]));
  const table = sortTable(season.teams).map((r, i) => ({ pos: i + 1, ...teams[r.auctionTeamId], group: r.group, played: r.played, won: r.won, lost: r.lost, noResult: r.noResult, points: r.points, nrr: Math.round(nrr(r) * 1000) / 1000, form: r.form, finish: r.finish }));
  const fixtures = await prisma.fixture.findMany({ where: { seasonId }, orderBy: { matchNo: 'asc' }, select: { id: true, matchNo: true, stage: true, homeTeamId: true, awayTeamId: true, venueCode: true, status: true, winnerTeamId: true, resultText: true, isNoResult: true, homeRuns: true, homeWkts: true, homeBalls: true, awayRuns: true, awayWkts: true, awayBalls: true, potmId: true } });
  const { byId } = await playerData();
  const next = fixtures.find((f) => f.status !== 'DONE') || null;
  const myNext = mine ? fixtures.find((f) => f.status !== 'DONE' && (f.homeTeamId === mine.id || f.awayTeamId === mine.id)) : null;
  // leaderboards so far
  const agg = await aggregateStats(seasonId);
  const top = (f, n = 5) => [...agg].sort(f).slice(0, n);
  const leaders = {
    runs: top((a, b) => b.runs - a.runs).map((r) => ({ playerId: r.playerId, name: byId[r.playerId]?.fullName, team: teams[r.auctionTeamId]?.shortName, value: r.runs, matches: r.matches, sr: r.balls ? Math.round((r.runs / r.balls) * 1000) / 10 : 0, hs: r.hs })),
    wickets: top((a, b) => b.wickets - a.wickets || a.runsConceded / Math.max(1, a.bowlBalls) - b.runsConceded / Math.max(1, b.bowlBalls)).map((r) => ({ playerId: r.playerId, name: byId[r.playerId]?.fullName, team: teams[r.auctionTeamId]?.shortName, value: r.wickets, matches: r.matches, econ: r.bowlBalls ? Math.round((r.runsConceded / r.bowlBalls) * 60) / 10 : 0 })),
    mvp: top((a, b) => b.points - a.points).map((r) => ({ playerId: r.playerId, name: byId[r.playerId]?.fullName, team: teams[r.auctionTeamId]?.shortName, value: Math.round(r.points), matches: r.matches })),
  };
  const myTeamRow = mine ? season.teams.find((t) => t.auctionTeamId === mine.id) : null;
  const career = mine ? careerDto(await getCareer(user.id)) : null;
  return {
    season: { id: season.id, auctionId: season.auctionId, status: season.status, nextMatchNo: season.nextMatchNo, championTeamId: season.championTeamId, runnerUpTeamId: season.runnerUpTeamId, awards: parse(season.awards), isMultiplayer: season.auction.isMultiplayer, auctionName: season.auction.name },
    isHost: isHost(season, user), myTeamId: mine?.id ?? null, teams, table, fixtures: fixtures.map((f) => ({ ...f, stageLabel: STAGE_LABEL[f.stage], potmName: f.potmId ? byId[f.potmId]?.fullName : null })),
    nextFixtureId: next?.id ?? null, myNextFixtureId: myNext?.id ?? null, leaders, career,
    sponsor: myTeamRow ? parse(myTeamRow.sponsor) : null, sponsorOffers: myTeamRow && !myTeamRow.sponsor && career ? sponsorOffers(career.level) : null,
  };
}

async function aggregateStats(seasonId) {
  const rows = await prisma.playerMatchStat.findMany({ where: { seasonId } });
  const m = new Map();
  for (const r of rows) {
    const a = m.get(r.playerId) || { playerId: r.playerId, auctionTeamId: r.auctionTeamId, matches: 0, runs: 0, balls: 0, fours: 0, sixes: 0, outs: 0, hs: 0, bowlBalls: 0, runsConceded: 0, wickets: 0, catches: 0, points: 0, fifties: 0, hundreds: 0 };
    a.matches += 1; a.runs += r.runs; a.balls += r.balls; a.fours += r.fours; a.sixes += r.sixes; a.outs += r.out ? 1 : 0; a.hs = Math.max(a.hs, r.runs);
    a.bowlBalls += r.bowlBalls; a.runsConceded += r.runsConceded; a.wickets += r.wickets; a.catches += r.catches; a.points += r.points;
    if (r.runs >= 100) a.hundreds++; else if (r.runs >= 50) a.fifties++;
    m.set(r.playerId, a);
  }
  return [...m.values()];
}

export async function seasonStats(seasonId, user) {
  const season = await loadSeasonFull(seasonId);
  await access(season, user);
  const { byId } = await playerData();
  const teams = Object.fromEntries(season.auction.teams.map((at) => [at.id, teamInfo(at)]));
  const agg = await aggregateStats(seasonId);
  const conds = await prisma.seasonPlayer.findMany({ where: { seasonId } });
  const cond = Object.fromEntries(conds.map((c) => [c.playerId, c]));
  return {
    players: agg.map((r) => ({ ...r, points: Math.round(r.points), name: byId[r.playerId]?.fullName, role: byId[r.playerId]?.role, team: teams[r.auctionTeamId]?.shortName, form: cond[r.playerId]?.form ?? 1 })),
  };
}

// ---------------- squad / XI / sponsor ----------------
export async function squadView(seasonId, user, auctionTeamId) {
  const season = await loadSeasonFull(seasonId);
  const mine = await access(season, user);
  const atId = Number(auctionTeamId) || mine?.id;
  const at = season.auction.teams.find((t) => t.id === atId);
  if (!at) throw new AppError(404, 'Team not found');
  const { byId } = await playerData();
  const conds = await prisma.seasonPlayer.findMany({ where: { seasonId, auctionTeamId: atId } });
  const agg = (await aggregateStats(seasonId)).filter((r) => r.auctionTeamId === atId);
  const st = season.teams.find((t) => t.auctionTeamId === atId);
  const side = await sideFor(season, at, byId, conds);
  return {
    team: teamInfo(at), editable: mine?.id === atId,
    xi: side.xi, captainId: side.captainId, keeperId: side.keeperId, custom: !!parse(st.xiJson),
    players: at.squad.map((sp) => {
      const p = byId[sp.playerId]; const c = conds.find((x) => x.playerId === sp.playerId); const s = agg.find((x) => x.playerId === sp.playerId);
      return { id: p.id, name: p.fullName, role: p.role, isOverseas: p.isOverseas, bowlingType: p.bowlingType, battingRating: p.battingRating, bowlingRating: p.bowlingRating, overallRating: p.overallRating, price: sp.price, form: c?.form ?? 1, injuredFor: c?.injuredFor ?? 0, injury: c?.injury ?? null, stats: s ? { matches: s.matches, runs: s.runs, wickets: s.wickets, points: Math.round(s.points) } : null };
    }),
  };
}

async function sideFor(season, at, byId, condsForTeam) {
  const st = season.teams.find((t) => t.auctionTeamId === at.id);
  const injured = new Set(condsForTeam.filter((c) => c.injuredFor > 0).map((c) => c.playerId));
  const squad = at.squad.map((s) => byId[s.playerId]).filter((p) => p && !injured.has(p.id));
  const saved = parse(st?.xiJson);
  const usable = saved && saved.playerIds.every((id) => !injured.has(id)) ? saved : null;
  return buildSide(squad.length >= 11 ? squad : at.squad.map((s) => byId[s.playerId]), usable);
}

export async function setXI(seasonId, user, { playerIds, captainId }) {
  const season = await loadSeasonFull(seasonId);
  const mine = await access(season, user);
  if (!mine) throw new AppError(403, 'Only franchise managers can pick an XI');
  const { byId } = await playerData();
  const ids = (playerIds || []).map(Number);
  if (ids.length !== 11 || new Set(ids).size !== 11) throw new AppError(400, 'Pick exactly 11 different players');
  const squadIds = new Set(mine.squad.map((s) => s.playerId));
  if (!ids.every((id) => squadIds.has(id))) throw new AppError(400, 'All players must be from your squad');
  const injured = await prisma.seasonPlayer.findMany({ where: { seasonId, playerId: { in: ids }, injuredFor: { gt: 0 } } });
  if (injured.length) throw new AppError(400, `${byId[injured[0].playerId].fullName} is injured`);
  const problems = validateXI(ids.map((id) => byId[id]));
  const hard = problems.filter((p) => /overseas|keeper/i.test(p));
  if (hard.length) throw new AppError(400, hard[0]);
  const cap = ids.includes(Number(captainId)) ? Number(captainId) : ids[0];
  await prisma.seasonTeam.update({ where: { seasonId_auctionTeamId: { seasonId, auctionTeamId: mine.id } }, data: { xiJson: JSON.stringify({ playerIds: ids, captainId: cap }) } });
  return { ok: true, warnings: problems.filter((p) => !hard.includes(p)) };
}

export async function resetXIChoice(seasonId, user) {
  const season = await loadSeasonFull(seasonId);
  const mine = await access(season, user);
  if (!mine) throw new AppError(403, 'Only franchise managers can pick an XI');
  await prisma.seasonTeam.update({ where: { seasonId_auctionTeamId: { seasonId, auctionTeamId: mine.id } }, data: { xiJson: null } });
  return { ok: true };
}

export async function chooseSponsor(seasonId, user, sponsorId) {
  const season = await loadSeasonFull(seasonId);
  const mine = await access(season, user);
  if (!mine) throw new AppError(403, 'Only franchise managers can sign sponsors');
  const row = season.teams.find((t) => t.auctionTeamId === mine.id);
  if (row.sponsor) throw new AppError(409, 'You already signed a sponsor this season');
  const career = careerDto(await getCareer(user.id));
  const offer = sponsorOffers(career.level).find((o) => o.id === sponsorId);
  if (!offer) throw new AppError(400, 'Unknown sponsor');
  await prisma.seasonTeam.update({ where: { id: row.id }, data: { sponsor: JSON.stringify(offer) } });
  return offer;
}

// ---------------- match preparation ----------------
async function buildMatchState(season, fixture) {
  const { byId, data } = await playerData();
  const conds = await prisma.seasonPlayer.findMany({ where: { seasonId: season.id, auctionTeamId: { in: [fixture.homeTeamId, fixture.awayTeamId] } } });
  const mk = async (atId, key) => {
    const at = season.auction.teams.find((t) => t.id === atId);
    const side = await sideFor(season, at, byId, conds.filter((c) => c.auctionTeamId === atId));
    const human = at.isHuman && !!at.userId;
    const career = human ? await getCareer(at.userId) : null;
    const pers = parse(at.team.personality, {});
    return {
      key, atId, code: at.team.code, name: at.team.name, shortName: at.team.shortName, primaryColor: at.team.primaryColor, secondaryColor: at.team.secondaryColor, xi: side.xi, captainId: side.captainId, keeperId: side.keeperId,
      human, userId: human ? at.userId : null, aggression: pers.aggression || 1,
      training: career?.trainingLevel || 0, stadium: career?.stadiumLevel || 0,
    };
  };
  const st = createMatch({
    seed: (season.seed + fixture.matchNo * 7717) % 2147483647, teams: { A: await mk(fixture.homeTeamId, 'A'), B: await mk(fixture.awayTeamId, 'B') },
    venueCode: fixture.venueCode, venues: data.venues, homeKey: 'A',
  });
  st.stage = fixture.stage; st.log = [];
  return st;
}

async function matchCtx(seasonId) {
  const { byId, profiles } = await playerData();
  const conds = await prisma.seasonPlayer.findMany({ where: { seasonId }, select: { playerId: true, form: true } });
  return { players: byId, profiles, form: Object.fromEntries(conds.map((c) => [c.playerId, c.form])) };
}

/** Compact event for clients/commentary. */
const compact = (e) => {
  const o = { n: e.n, inn: e.inn, over: e.over, ball: e.ball, b: e.batterId, ns: e.nonStrikerId, bw: e.bowlerId, o: e.outcome, r: e.runs, x: e.extras, s: e.score, bm: e.batMode, wm: e.bowlMode };
  for (const k of ['wicket', 'newBatterId', 'milestone', 'overEnd', 'overRuns', 'inningsEnd', 'matchEnd', 'result', 'target', 'superOver', 'superOverChase', 'freeHit', 'legByes', 'shot', 'isSuper', 'partnership']) if (e[k] != null && e[k] !== false) o[k] = e[k];
  return o;
};

// ---------------- live match ----------------
function controlKeys(state, userId) { return ['A', 'B'].filter((k) => state.teams[k].human && state.teams[k].userId === userId); }

export async function getMatch(seasonId, fixtureId, user) {
  const season = await loadSeasonFull(seasonId);
  await access(season, user);
  const fx = await prisma.fixture.findFirst({ where: { id: fixtureId, seasonId } });
  if (!fx) throw new AppError(404, 'Fixture not found');
  const ctx = await matchCtx(seasonId);
  const hostFlag = isHost(season, user);
  if (fx.status === 'DONE') return { fixture: fixtureDto(fx), isHost: hostFlag, done: true, summary: parse(fx.summary), recent: parse(fx.summary)?.log?.slice(-12) || [] };
  if (fx.status === 'SCHEDULED') {
    const st = await buildMatchState(season, fx);
    return { fixture: fixtureDto(fx), isHost: hostFlag, preview: true, isNext: fx.matchNo === season.nextMatchNo, view: matchView(st, ctx), myKeys: controlKeys(st, user.id) };
  }
  const st = parse(fx.state);
  return { fixture: fixtureDto(fx), isHost: hostFlag, view: matchView(st, ctx), myKeys: controlKeys(st, user.id), recent: (st.log || []).slice(-12) };
}
const fixtureDto = (f) => ({ id: f.id, matchNo: f.matchNo, stage: f.stage, stageLabel: STAGE_LABEL[f.stage], homeTeamId: f.homeTeamId, awayTeamId: f.awayTeamId, venueCode: f.venueCode, status: f.status, resultText: f.resultText, winnerTeamId: f.winnerTeamId });

/** Starts the next fixture (toss). Only the managers of the two sides, or the host, may start it. */
export function startMatch(seasonId, fixtureId, user) {
  return withLock(seasonId, async () => {
    const season = await loadSeasonFull(seasonId);
    await access(season, user);
    const fx = await prisma.fixture.findFirst({ where: { id: fixtureId, seasonId } });
    if (!fx) throw new AppError(404, 'Fixture not found');
    if (fx.status !== 'SCHEDULED') return getMatch(seasonId, fixtureId, user);
    if (fx.matchNo !== season.nextMatchNo) throw new AppError(409, `Match ${season.nextMatchNo} has to be played first`);
    const st = await buildMatchState(season, fx);
    const involved = [st.teams.A, st.teams.B].some((t) => t.userId === user.id);
    if (!involved && !isHost(season, user)) throw new AppError(403, 'Only the two managers or the host can start this match');
    const ctx = await matchCtx(seasonId);
    let events = [];
    if (st.status === 'DONE') { // washed out before the toss
      await finalize(season, fx, st, ctx);
    } else {
      const winner = doToss(st);
      if (!st.teams[winner].human) setTossDecision(st, aiTossDecision(st, winner));
      await prisma.fixture.update({ where: { id: fx.id }, data: { status: 'LIVE', state: JSON.stringify(st) } });
    }
    emitter(seasonRoom(seasonId), 'season:match', { fixtureId: fx.id, view: matchView(st, ctx), events });
    emitter(seasonRoom(seasonId), 'season:update', { seasonId });
    return { fixture: fixtureDto({ ...fx, status: st.status === 'DONE' ? 'DONE' : 'LIVE' }), isHost: isHost(season, user), view: matchView(st, ctx), myKeys: controlKeys(st, user.id), events };
  });
}

/**
 * Applies one manager action to a live match.
 * type: TOSS {decision BAT|BOWL} | BAT_MODE {mode, scope over|ball} | BOWL {bowlerId?, mode?} | BALL | OVER | INNINGS | MATCH
 */
export function matchAction(seasonId, fixtureId, user, action) {
  return withLock(seasonId, async () => {
    const season = await loadSeasonFull(seasonId);
    await access(season, user);
    const fx = await prisma.fixture.findFirst({ where: { id: fixtureId, seasonId } });
    if (!fx) throw new AppError(404, 'Fixture not found');
    if (fx.status !== 'LIVE') throw new AppError(409, fx.status === 'DONE' ? 'This match is over' : 'Start the match first');
    const st = parse(fx.state);
    const ctx = await matchCtx(seasonId);
    const mineKeys = controlKeys(st, user.id);
    const host = isHost(season, user);
    if (!mineKeys.length && !host) throw new AppError(403, 'You do not manage either side in this match');
    const type = String(action.type || '').toUpperCase();
    let events = [];
    const inn = st.current >= 0 ? currentInnings(st) : null;
    try {
      switch (type) {
        case 'TOSS': {
          if (!st.toss || st.toss.decision) throw new AppError(409, 'No toss decision pending');
          if (!mineKeys.includes(st.toss.winner)) throw new AppError(403, 'Only the captain who won the toss decides');
          if (!['BAT', 'BOWL'].includes(action.decision)) throw new AppError(400, 'Choose BAT or BOWL');
          setTossDecision(st, action.decision);
          break;
        }
        case 'BAT_MODE': {
          if (!inn || !mineKeys.includes(inn.batKey)) throw new AppError(403, 'You are not batting');
          if (!BAT_MODES.includes(action.mode)) throw new AppError(400, 'Invalid batting mode');
          setBattingMode(st, action.mode, action.scope === 'ball' ? 'ball' : 'over');
          break;
        }
        case 'BOWL': {
          if (!inn || !mineKeys.includes(inn.bowlKey)) throw new AppError(403, 'You are not bowling');
          if (action.mode && !BOWL_MODES.includes(action.mode)) throw new AppError(400, 'Invalid bowling mode');
          setBowling(st, ctx, { bowlerId: action.bowlerId ?? null, mode: action.mode || null });
          break;
        }
        case 'BALL': case 'OVER': case 'INNINGS': case 'MATCH': {
          if (st.toss && !st.toss.decision) throw new AppError(409, 'Waiting for the toss decision');
          // In a head-to-head game the bowling manager picks the bowler before an over can start.
          const bowlSide = st.teams[inn.bowlKey];
          const auto = type === 'INNINGS' || type === 'MATCH';
          if (!auto && !inn.inOver && bowlSide.human && !mineKeys.includes(inn.bowlKey) && (inn.bowler == null || inn.bowler === inn.lastBowler)) {
            throw new AppError(409, `Waiting for ${bowlSide.shortName} to pick a bowler`);
          }
          if (auto && mineKeys.length === 1 && st.teams.A.human && st.teams.B.human && !host) {
            // head-to-head: simulating needs both managers to agree – only the host may force it
            throw new AppError(403, 'In a head-to-head match only the host can simulate – play ball by ball or over by over');
          }
          if (type === 'BALL') events = [bowlBall(st, ctx)];
          else if (type === 'OVER') events = playOver(st, ctx);
          else if (type === 'INNINGS') events = playInnings(st, ctx, { auto: true });
          else events = simulateMatch(st, ctx);
          break;
        }
        default: throw new AppError(400, 'Unknown action');
      }
    } catch (e) {
      if (e instanceof AppError) throw e;
      throw new AppError(400, e.message);
    }
    const cev = events.map(compact);
    st.log = [...(st.log || []), ...cev].slice(-400);
    if (st.status === 'DONE') await finalize(season, fx, st, ctx);
    else await prisma.fixture.update({ where: { id: fx.id }, data: { state: JSON.stringify(st) } });
    const view = matchView(st, ctx);
    // big batches (full-match sims) are trimmed for the socket
    emitter(seasonRoom(seasonId), 'season:match', { fixtureId: fx.id, view, events: cev.length > 40 ? cev.slice(-40) : cev, by: user.id });
    if (st.status === 'DONE') emitter(seasonRoom(seasonId), 'season:update', { seasonId });
    return { view, events: cev, myKeys: mineKeys, done: st.status === 'DONE' };
  });
}

// ---------------- finishing a match ----------------
function scorecardStats(st) {
  const stats = {};
  const get = (id, key) => (stats[id] ||= { playerId: id, key, batted: false, runs: 0, balls: 0, fours: 0, sixes: 0, out: false, bowlBalls: 0, runsConceded: 0, wickets: 0, dots: 0, maidens: 0, catches: 0, stumpings: 0, runOuts: 0 });
  for (const k of ['A', 'B']) for (const id of st.teams[k].xi) get(id, k);
  for (const inn of st.innings) {
    for (const b of Object.values(inn.batters)) {
      const s = get(b.id, inn.batKey); s.batted = true; s.runs += b.runs; s.balls += b.balls; s.fours += b.fours; s.sixes += b.sixes; if (b.out) s.out = true;
      if (b.out && b.fielderId != null) {
        const f = get(b.fielderId, inn.bowlKey);
        if (b.how === 'caught' || b.how === 'caught and bowled') f.catches++;
        else if (b.how === 'stumped') f.stumpings++;
        else if (b.how === 'run out') f.runOuts++;
      }
    }
    for (const w of Object.values(inn.bowlers)) { const s = get(w.id, inn.bowlKey); s.bowlBalls += w.legal; s.runsConceded += w.runs; s.wickets += w.wkts; s.dots += w.dots; s.maidens += w.maidens; }
  }
  for (const s of Object.values(stats)) s.points = impactPoints(s);
  return stats;
}

async function finalize(season, fx, st, ctx) {
  const main = st.innings.filter((i) => !i.isSuper);
  const noResult = st.result?.type === 'NO_RESULT';
  const A = st.teams.A; const B = st.teams.B;
  let winnerId = null; let loserId = null;
  if (!noResult) { winnerId = st.teams[st.result.winnerKey].atId; loserId = winnerId === A.atId ? B.atId : A.atId; }
  if (noResult && fx.stage !== 'LEAGUE') { winnerId = A.atId; loserId = B.atId; st.result.text += ` – ${A.name} advance as the higher seed`; }
  const stats = scorecardStats(st);
  const winKey = winnerId === A.atId ? 'A' : winnerId === B.atId ? 'B' : null;
  const potm = noResult ? null : Object.values(stats).sort((a, b) => (b.points + (b.key === winKey ? 10 : 0)) - (a.points + (a.key === winKey ? 10 : 0)))[0];
  const innOf = (key) => main.find((i) => i.batKey === key);
  const sumFor = (key) => { const i = innOf(key); return i ? { runs: i.runs, wkts: i.wkts, balls: i.legal, nrrBalls: nrrBalls(i, i.overs) } : null; };
  const sa = sumFor('A'); const sb = sumFor('B');
  const keyMoments = (st.log || []).filter((e) => e.wicket || e.milestone || e.superOver || e.inningsEnd).slice(-60);
  const summary = { view: matchView(st, ctx), log: st.log || [], keyMoments, potm: potm && { playerId: potm.playerId, name: ctx.players[potm.playerId]?.fullName, points: Math.round(potm.points) } };
  const rng = createRng((season.seed ^ (fx.matchNo * 2654435761)) >>> 0);
  const humanUsers = [A, B].filter((t) => t.human && t.userId);

  await prisma.$transaction(async (tx) => {
    await tx.fixture.update({
      where: { id: fx.id },
      data: {
        status: 'DONE', state: null, summary: JSON.stringify(summary), winnerTeamId: winnerId, resultText: st.result.text, isNoResult: noResult, potmId: potm?.playerId ?? null,
        homeRuns: sa?.runs ?? null, homeWkts: sa?.wkts ?? null, homeBalls: sa?.balls ?? null, awayRuns: sb?.runs ?? null, awayWkts: sb?.wkts ?? null, awayBalls: sb?.balls ?? null, playedAt: new Date(),
      },
    });
    if (main.length) {
      await tx.playerMatchStat.createMany({ data: Object.values(stats).map((s) => ({ seasonId: season.id, fixtureId: fx.id, playerId: s.playerId, auctionTeamId: st.teams[s.key].atId, batted: s.batted, runs: s.runs, balls: s.balls, fours: s.fours, sixes: s.sixes, out: s.out, bowlBalls: s.bowlBalls, runsConceded: s.runsConceded, wickets: s.wickets, dots: s.dots, maidens: s.maidens, catches: s.catches, stumpings: s.stumpings, runOuts: s.runOuts, points: s.points })) });
    }
    // points table (league only)
    if (fx.stage === 'LEAGUE') {
      for (const [key, team, opp] of [['A', A, 'B'], ['B', B, 'A']]) {
        const res = noResult ? 'N' : team.atId === winnerId ? 'W' : 'L';
        const row = await tx.seasonTeam.findUnique({ where: { seasonId_auctionTeamId: { seasonId: season.id, auctionTeamId: team.atId } } });
        const mine = sumFor(key); const theirs = sumFor(opp);
        const nrrCount = !noResult && mine && theirs;
        await tx.seasonTeam.update({
          where: { id: row.id },
          data: {
            played: { increment: 1 }, won: { increment: res === 'W' ? 1 : 0 }, lost: { increment: res === 'L' ? 1 : 0 }, noResult: { increment: res === 'N' ? 1 : 0 },
            points: { increment: res === 'W' ? 2 : res === 'N' ? 1 : 0 },
            runsFor: { increment: nrrCount ? mine.runs : 0 }, ballsFor: { increment: nrrCount ? mine.nrrBalls : 0 },
            runsAgainst: { increment: nrrCount ? theirs.runs : 0 }, ballsAgainst: { increment: nrrCount ? theirs.nrrBalls : 0 },
            form: (row.form + res).slice(-5),
          },
        });
      }
    }
    // form + injuries for both squads
    const conds = await tx.seasonPlayer.findMany({ where: { seasonId: season.id, auctionTeamId: { in: [A.atId, B.atId] } } });
    for (const c of conds) {
      const s = stats[c.playerId];
      const played = !!s && main.length > 0;
      const teamKey = c.auctionTeamId === A.atId ? 'A' : 'B';
      let injuredFor = Math.max(0, c.injuredFor - 1); let injury = injuredFor ? c.injury : null;
      if (played && !injuredFor) {
        const p = ctx.players[c.playerId];
        const base = p?.bowlingType === 'PACE' && s.bowlBalls >= 18 ? 0.012 : 0.005;
        const risk = base * (1 - 0.12 * (st.teams[teamKey].training || 0));
        if (rng.next() < risk) { injuredFor = 1 + Math.floor(rng.next() * 3); injury = INJURIES[Math.floor(rng.next() * INJURIES.length)]; }
      }
      const form = nextForm(c.form, s?.points || 0, played);
      if (form !== c.form || injuredFor !== c.injuredFor || injury !== c.injury) await tx.seasonPlayer.update({ where: { id: c.id }, data: { form, injuredFor, injury } });
    }
    // manager rewards
    for (const t of humanUsers) {
      const res = noResult ? 'noResult' : t.atId === winnerId ? 'win' : 'loss';
      const row = await tx.seasonTeam.findUnique({ where: { seasonId_auctionTeamId: { seasonId: season.id, auctionTeamId: t.atId } } });
      const sponsor = parse(row.sponsor);
      const gate = t.key === st.homeKey ? REWARDS.homeGatePerLevel * (t.stadium || 0) : 0;
      const coins = REWARDS[res] + (sponsor?.perMatch || 0) + gate;
      await tx.seasonTeam.update({ where: { id: row.id }, data: { coinsEarned: { increment: coins } } });
      const c = await getCareer(t.userId, tx);
      await tx.managerCareer.update({ where: { id: c.id }, data: { coins: { increment: coins }, xp: { increment: XP[res] }, reputation: Math.max(0, c.reputation + (REP[res] || 0)), matches: { increment: 1 }, wins: { increment: res === 'win' ? 1 : 0 } } });
    }
    await tx.season.update({ where: { id: season.id }, data: { nextMatchNo: fx.matchNo + 1 } });
  }, { timeout: 20000 });
  await progressSeason(season.id);
}

/** Creates playoff fixtures when their participants are known, and closes the season after the final. */
async function progressSeason(seasonId) {
  const season = await prisma.season.findUnique({ where: { id: seasonId }, include: { teams: true, fixtures: { where: { stage: { not: 'LEAGUE' } } } } });
  const leagueLeft = await prisma.fixture.count({ where: { seasonId, stage: 'LEAGUE', status: { not: 'DONE' } } });
  if (leagueLeft) return;
  const table = sortTable(season.teams);
  const done = season.fixtures.filter((f) => f.status === 'DONE');
  const has = (s) => season.fixtures.some((f) => f.stage === s);
  const venueOf = async (atId) => (await prisma.auctionTeam.findUnique({ where: { id: atId }, include: { team: true } })).team.code;
  const add = async (stage, matchNo) => {
    const { home, away } = playoffPairing(stage, table, done);
    await prisma.fixture.create({ data: { seasonId, matchNo, stage, homeTeamId: home, awayTeamId: away, venueCode: await venueOf(home) } });
  };
  if (!has('QUALIFIER1')) {
    await add('QUALIFIER1', LEAGUE_MATCHES + 1); await add('ELIMINATOR', LEAGUE_MATCHES + 2);
    await prisma.season.update({ where: { id: seasonId }, data: { status: 'PLAYOFFS' } });
    return;
  }
  const isDone = (s) => done.some((f) => f.stage === s);
  if (isDone('QUALIFIER1') && isDone('ELIMINATOR') && !has('QUALIFIER2')) { await add('QUALIFIER2', LEAGUE_MATCHES + 3); return; }
  if (isDone('QUALIFIER2') && !has('FINAL')) { await add('FINAL', LEAGUE_MATCHES + 4); return; }
  if (isDone('FINAL') && season.status !== 'COMPLETED') await completeSeason(seasonId, table, done);
}

async function completeSeason(seasonId, table, playoffs) {
  const season = await loadSeasonFull(seasonId);
  const { byId } = await playerData();
  const f = (s) => playoffs.find((x) => x.stage === s);
  const final = f('FINAL');
  const champion = final.winnerTeamId; const runnerUp = final.homeTeamId === champion ? final.awayTeamId : final.homeTeamId;
  const loser = (x) => (x.winnerTeamId === x.homeTeamId ? x.awayTeamId : x.homeTeamId);
  const finish = { [champion]: 'CHAMPION', [runnerUp]: 'RUNNER_UP', [loser(f('QUALIFIER2'))]: 'QUALIFIER2', [loser(f('ELIMINATOR'))]: 'ELIMINATOR' };
  const prices = Object.fromEntries(season.auction.teams.flatMap((t) => t.squad.map((s) => [s.playerId, s.price])));
  const agg = await aggregateStats(seasonId);
  const awards = computeAwards(agg, byId, prices);
  const awardWinners = Object.entries(awards).filter(([k]) => k !== 'teamOfSeason').map(([, v]) => v).filter(Boolean);
  const top4 = new Set(table.slice(0, 4).map((r) => r.auctionTeamId));
  await prisma.$transaction(async (tx) => {
    await tx.season.update({ where: { id: seasonId }, data: { status: 'COMPLETED', championTeamId: champion, runnerUpTeamId: runnerUp, awards: JSON.stringify(awards) } });
    for (const row of season.teams) {
      await tx.seasonTeam.update({ where: { id: row.id }, data: { finish: finish[row.auctionTeamId] || 'LEAGUE' } });
      const at = season.auction.teams.find((t) => t.id === row.auctionTeamId);
      if (!at?.isHuman || !at.userId) continue;
      const pos = table.findIndex((r) => r.auctionTeamId === at.id) + 1;
      const playoffsReached = top4.has(at.id); const isChamp = at.id === champion;
      const sponsor = parse(row.sponsor);
      const sponsorBonus = sponsorGoalMet(sponsor, { wins: table.find((r) => r.auctionTeamId === at.id).won, reachedPlayoffs: playoffsReached, champion: isChamp }) ? sponsor.bonus : 0;
      const myAwards = awardWinners.filter((a) => a.auctionTeamId === at.id).length;
      const coins = (playoffsReached ? REWARDS.playoffs : 0) + (at.id === runnerUp ? REWARDS.finalist : 0) + (isChamp ? REWARDS.champion : 0) + sponsorBonus + myAwards * REWARDS.award;
      const xp = (playoffsReached ? XP.playoffs : 0) + (isChamp ? XP.champion : 0) + myAwards * XP.award;
      const c = await getCareer(at.userId, tx);
      const history = parse(c.history, []);
      history.unshift({ seasonId, auctionId: season.auctionId, team: at.team.shortName, position: pos, finish: finish[at.id] || 'LEAGUE', champion: isChamp, coins: row.coinsEarned + coins, sponsorBonus, date: new Date().toISOString() });
      await tx.managerCareer.update({
        where: { id: c.id },
        data: {
          coins: { increment: coins }, xp: { increment: xp }, reputation: c.reputation + (playoffsReached ? REP.playoffs : 0) + (isChamp ? REP.champion : 0),
          seasons: { increment: 1 }, titles: { increment: isChamp ? 1 : 0 }, playoffs: { increment: playoffsReached ? 1 : 0 }, history: JSON.stringify(history.slice(0, 30)),
        },
      });
      await tx.seasonTeam.update({ where: { id: row.id }, data: { coinsEarned: { increment: coins } } });
    }
  }, { timeout: 20000 });
}

// ---------------- simulation of other fixtures ----------------
/**
 * Simulates upcoming fixtures. mode: 'NEXT' (one match), 'TO_MY_MATCH' (until a fixture involving a human
 * manager), 'ALL' (to the end, auto-playing human matches too – host only).
 */
export function advance(seasonId, user, mode = 'TO_MY_MATCH') {
  return withLock(seasonId, async () => {
    let season = await loadSeasonFull(seasonId);
    const mine = await access(season, user);
    if (!isHost(season, user) && season.auction.isMultiplayer) throw new AppError(403, 'Only the host advances the season in a multiplayer room');
    if (!mine && !isHost(season, user)) throw new AppError(403, 'Not allowed');
    if (mode === 'ALL' && !isHost(season, user)) throw new AppError(403, 'Only the host can simulate the whole season');
    const humans = new Set(season.auction.teams.filter((t) => t.isHuman && t.userId).map((t) => t.id));
    const ctx = await matchCtx(seasonId);
    let simulated = 0; let stoppedAt = null;
    for (let guard = 0; guard < 80; guard++) {
      season = await loadSeasonFull(seasonId);
      if (season.status === 'COMPLETED') break;
      const fx = await prisma.fixture.findFirst({ where: { seasonId, matchNo: season.nextMatchNo } });
      if (!fx) break;
      const humanGame = humans.has(fx.homeTeamId) || humans.has(fx.awayTeamId);
      if (humanGame && mode !== 'ALL') { stoppedAt = fx.id; break; }
      let st = fx.status === 'LIVE' ? parse(fx.state) : await buildMatchState(season, fx);
      simulateMatch(st, ctx);
      st.log = [];
      await finalize(season, fx, st, ctx);
      Object.assign(ctx, await matchCtx(seasonId));
      simulated++;
      if (mode === 'NEXT') break;
    }
    emitter(seasonRoom(seasonId), 'season:update', { seasonId });
    return { simulated, stoppedAt };
  });
}

/** Quick-sims one fixture (a manager's own match, or any match for the host). */
export function quickSim(seasonId, fixtureId, user) {
  return withLock(seasonId, async () => {
    const season = await loadSeasonFull(seasonId);
    await access(season, user);
    const fx = await prisma.fixture.findFirst({ where: { id: fixtureId, seasonId } });
    if (!fx) throw new AppError(404, 'Fixture not found');
    if (fx.status === 'DONE') throw new AppError(409, 'Already played');
    if (fx.matchNo !== season.nextMatchNo) throw new AppError(409, `Match ${season.nextMatchNo} has to be played first`);
    const ctx = await matchCtx(seasonId);
    const st = fx.status === 'LIVE' ? parse(fx.state) : await buildMatchState(season, fx);
    const involved = [st.teams.A, st.teams.B].filter((t) => t.human);
    const mineIn = involved.some((t) => t.userId === user.id);
    if (!mineIn && !isHost(season, user)) throw new AppError(403, 'Only the managers of this match or the host can simulate it');
    if (involved.length === 2 && !isHost(season, user)) throw new AppError(403, 'Head-to-head matches can only be auto-simulated by the host');
    simulateMatch(st, ctx);
    await finalize(season, fx, st, ctx);
    emitter(seasonRoom(seasonId), 'season:update', { seasonId });
    const done = await prisma.fixture.findUnique({ where: { id: fx.id } });
    return { fixture: fixtureDto(done), summary: parse(done.summary) };
  });
}

export async function deleteSeason(seasonId, user) {
  const season = await loadSeasonFull(seasonId);
  if (!isHost(season, user)) throw new AppError(403, 'Only the host can delete a season');
  await prisma.season.delete({ where: { id: seasonId } });
  return { ok: true };
}
