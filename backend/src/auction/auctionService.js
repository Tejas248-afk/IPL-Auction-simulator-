// Database operations for auctions. Every money/squad mutation happens inside a transaction
// and is re-validated against the database row, never against client-supplied values.
import { prisma } from '../config/db.js';
import { AppError } from '../utils/errors.js';
import { emptyTeamState, applyPurchase, canAcquire, maxAllowedBid } from './rules.js';
import { rankTeams, generateBestXI, xiStrength, validateXI, battingOrder } from '../rankings/squadScoring.js';
import { DEFAULT_INCREMENTS, DEFAULT_WEIGHTS, DEFAULT_CATEGORY_ORDER, DEFAULT_CONFIG } from '../config/defaults.js';

const parse = (s, fallback) => { try { return JSON.parse(s); } catch { return fallback; } };

export async function getGameConfig() {
  let cfg = await prisma.gameConfig.findUnique({ where: { id: 1 } });
  if (!cfg) cfg = await prisma.gameConfig.create({ data: { id: 1, ...DEFAULT_CONFIG } });
  return {
    ...cfg,
    bidIncrements: parse(cfg.bidIncrements, DEFAULT_INCREMENTS),
    scoringWeights: parse(cfg.scoringWeights, DEFAULT_WEIGHTS),
    categoryOrder: parse(cfg.categoryOrder, DEFAULT_CATEGORY_ORDER),
  };
}

export function auctionConfig(a) {
  return {
    startingPurse: a.startingPurse, squadSize: a.squadSize, overseasLimit: a.overseasLimit, minIndian: a.minIndian,
    minBatters: a.minBatters, minBowlers: a.minBowlers, minAllRounders: a.minAllRounders, minWicketkeepers: a.minWicketkeepers,
    countdownSeconds: a.countdownSeconds, bidIncrements: parse(a.bidIncrements, DEFAULT_INCREMENTS), scoringWeights: parse(a.scoringWeights, DEFAULT_WEIGHTS),
  };
}

/** Validates that a configuration can actually produce complete squads with the current player pool. */
export function checkFeasibility(cfg, players) {
  const issues = [];
  const teams = 10;
  if (cfg.minIndian + cfg.overseasLimit < cfg.squadSize) issues.push(`Overseas limit (${cfg.overseasLimit}) + minimum Indians (${cfg.minIndian}) must be at least the squad size (${cfg.squadSize}).`);
  if (cfg.minIndian > cfg.squadSize) issues.push('Minimum Indian players cannot exceed the squad size.');
  if (cfg.minBatters + cfg.minBowlers + cfg.minAllRounders + cfg.minWicketkeepers > cfg.squadSize) issues.push('Role minimums exceed the squad size.');
  const indians = players.filter((p) => !p.isOverseas).length;
  if (players.length < teams * cfg.squadSize) issues.push(`The player pool (${players.length}) is smaller than ${teams} × ${cfg.squadSize} squad slots.`);
  if (indians < teams * cfg.minIndian) issues.push(`Not enough Indian players (${indians}) for ${teams} × ${cfg.minIndian}.`);
  const minBase = Math.min(...players.map((p) => p.basePrice));
  if (cfg.startingPurse < cfg.squadSize * minBase) issues.push('Starting purse is too small to complete a squad at minimum base prices.');
  return issues;
}

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I to avoid typos
async function newRoomCode(tx) {
  for (let i = 0; i < 20; i++) {
    const code = Array.from({ length: 6 }, () => ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)]).join('');
    if (!(await tx.auction.findUnique({ where: { roomCode: code } }))) return code;
  }
  throw new AppError(500, 'Could not generate a room code');
}

export async function createAuction(userId, { teamCode, difficulty, speed, name, overrides = {}, multiplayer = false }) {
  const team = await prisma.team.findUnique({ where: { code: teamCode } });
  if (!team) throw new AppError(400, 'Unknown franchise');
  const base = await getGameConfig();
  const cfg = { ...base, ...overrides };
  const players = await prisma.player.findMany({ orderBy: [{ auctionOrder: 'asc' }, { overallRating: 'desc' }] });
  const issues = checkFeasibility(cfg, players);
  if (issues.length) throw new AppError(400, `Configuration cannot produce complete squads: ${issues.join(' ')}`);

  const catOrder = base.categoryOrder;
  const ordered = [...players].sort((a, b) => {
    const ca = catOrder.indexOf(a.category); const cb = catOrder.indexOf(b.category);
    return (ca === -1 ? 99 : ca) - (cb === -1 ? 99 : cb) || a.auctionOrder - b.auctionOrder || b.overallRating - a.overallRating;
  });
  const teams = await prisma.team.findMany({ orderBy: { id: 'asc' } });
  const count = await prisma.auction.count({ where: { userId } });

  return prisma.$transaction(async (tx) => {
    const auction = await tx.auction.create({
      data: {
        name: (name && String(name).trim().slice(0, 60)) || `Auction #${count + 1} – ${team.shortName}`,
        userId, humanTeamCode: team.code, difficulty: difficulty || base.defaultDifficulty, speed: speed || 'NORMAL',
        isMultiplayer: !!multiplayer, roomCode: multiplayer ? await newRoomCode(tx) : null,
        startingPurse: cfg.startingPurse, squadSize: cfg.squadSize, overseasLimit: cfg.overseasLimit, minIndian: cfg.minIndian,
        minBatters: cfg.minBatters, minBowlers: cfg.minBowlers, minAllRounders: cfg.minAllRounders, minWicketkeepers: cfg.minWicketkeepers,
        countdownSeconds: cfg.countdownSeconds, bidIncrements: JSON.stringify(cfg.bidIncrements), scoringWeights: JSON.stringify(cfg.scoringWeights),
      },
    });
    await tx.auctionTeam.createMany({ data: teams.map((t) => ({ auctionId: auction.id, teamId: t.id, isHuman: t.code === team.code, userId: t.code === team.code ? userId : null, purse: cfg.startingPurse })) });
    await tx.auctionPlayer.createMany({ data: ordered.map((p, i) => ({ auctionId: auction.id, playerId: p.id, lotNumber: i + 1, category: p.category })) });
    await tx.auctionLog.create({ data: { auctionId: auction.id, type: 'SYSTEM', message: multiplayer ? `Multiplayer room created. Host controls ${team.name}; friends can join the remaining franchises before the start.` : `Auction created. You control ${team.name}. Nine AI managers control the other franchises.` } });
    return auction;
  });
}

/** Loads everything the runner needs into memory. */
export async function loadRuntime(auctionId) {
  const auction = await prisma.auction.findUnique({
    where: { id: auctionId },
    include: { teams: { include: { team: true, user: { select: { id: true, username: true } }, squad: { include: { player: true } } } }, lots: { include: { player: true }, orderBy: { lotNumber: 'asc' } } },
  });
  if (!auction) throw new AppError(404, 'Auction not found');
  const cfg = auctionConfig(auction);
  const teams = new Map();
  for (const at of auction.teams) {
    const state = emptyTeamState(at.id, { teamId: at.teamId, code: at.team.code, name: at.team.name, shortName: at.team.shortName, primaryColor: at.team.primaryColor, secondaryColor: at.team.secondaryColor, isHuman: at.isHuman, userId: at.userId, username: at.user?.username || null, personality: parse(at.team.personality, null) });
    state.purse = cfg.startingPurse;
    for (const sp of at.squad) applyPurchase(state, sp.player, sp.price);
    // DB is the source of truth for purse; reconcile
    state.purse = at.purse; state.spent = at.spent;
    teams.set(at.id, state);
  }
  const reservePrice = Math.min(...auction.lots.map((l) => l.player.basePrice), 20);
  return { auction, cfg, teams, lots: auction.lots, reservePrice };
}

export async function recordBid(auctionId, playerId, auctionTeamId, amount, isAi) {
  await prisma.$transaction([
    prisma.bid.create({ data: { auctionId, playerId, auctionTeamId, amount, isAi } }),
    prisma.auction.update({ where: { id: auctionId }, data: { currentBid: amount, currentBidderId: auctionTeamId } }),
  ]);
}

export async function updateAuctionState(auctionId, data) {
  return prisma.auction.update({ where: { id: auctionId }, data });
}

export async function addLog(auctionId, type, message) {
  return prisma.auctionLog.create({ data: { auctionId, type, message } });
}

/**
 * Atomically sell a player. Re-validates purse, squad size and overseas limit from the DB row.
 * Throws if the player was already sold/processed (prevents double purchases).
 */
export async function completeSale({ auctionId, player, auctionTeamId, price, cfg, via = 'AUCTION', message }) {
  return prisma.$transaction(async (tx) => {
    const upd = await tx.auctionPlayer.updateMany({
      where: { auctionId, playerId: player.id, status: 'PENDING' },
      data: { status: 'SOLD', soldPrice: price, soldToId: auctionTeamId, soldVia: via },
    });
    if (upd.count !== 1) throw new AppError(409, 'Player has already been processed');
    const at = await tx.auctionTeam.findUnique({ where: { id: auctionTeamId } });
    if (!at || at.auctionId !== auctionId) throw new AppError(400, 'Invalid team');
    if (price <= 0 || at.purse < price) throw new AppError(400, 'Insufficient purse');
    if (at.playerCount >= cfg.squadSize) throw new AppError(400, 'Squad already complete');
    if (player.isOverseas && at.overseasCount >= cfg.overseasLimit) throw new AppError(400, 'Overseas limit reached');
    await tx.auctionTeam.update({
      where: { id: auctionTeamId },
      data: { purse: { decrement: price }, spent: { increment: price }, playerCount: { increment: 1 }, overseasCount: { increment: player.isOverseas ? 1 : 0 } },
    });
    await tx.squadPlayer.create({ data: { auctionId, auctionTeamId, playerId: player.id, price, acquiredVia: via } });
    await tx.auction.update({ where: { id: auctionId }, data: { lotStatus: 'SOLD' } });
    if (message) await tx.auctionLog.create({ data: { auctionId, type: 'SOLD', message } });
    const after = await tx.auctionTeam.findUnique({ where: { id: auctionTeamId } });
    if (after.purse < 0) throw new AppError(500, 'Negative purse prevented');
    return after;
  });
}

export async function markUnsold(auctionId, playerId, message) {
  return prisma.$transaction(async (tx) => {
    await tx.auctionPlayer.updateMany({ where: { auctionId, playerId, status: 'PENDING' }, data: { status: 'UNSOLD' } });
    await tx.auction.update({ where: { id: auctionId }, data: { lotStatus: 'UNSOLD' } });
    if (message) await tx.auctionLog.create({ data: { auctionId, type: 'UNSOLD', message } });
  });
}

export async function startAccelerationRound(auctionId, round) {
  const res = await prisma.auctionPlayer.updateMany({ where: { auctionId, status: 'UNSOLD' }, data: { status: 'PENDING', round } });
  await prisma.auction.update({ where: { id: auctionId }, data: { round } });
  await addLog(auctionId, 'SYSTEM', `Accelerated round ${round}: ${res.count} unsold players return to the auction.`);
  return res.count;
}

/**
 * After all rounds: allot remaining players at base price so every squad is complete.
 * Picks the best affordable, rule-compliant player for the team with the fewest players.
 */
export async function supplementaryAllotment(runtime) {
  const { auction, cfg, teams, reservePrice } = runtime;
  const pool = await prisma.auctionPlayer.findMany({ where: { auctionId: auction.id, status: { in: ['UNSOLD', 'PENDING'] } }, include: { player: true } });
  // Supplementary picks must be legal at base price; reset to PENDING so completeSale can claim them atomically.
  await prisma.auctionPlayer.updateMany({ where: { auctionId: auction.id, status: 'UNSOLD' }, data: { status: 'PENDING' } });
  const available = pool.map((l) => l.player).sort((a, b) => b.overallRating - a.overallRating);
  const allotments = [];
  let guard = 0;
  while (guard++ < 500) {
    const incomplete = [...teams.values()].filter((t) => t.playerCount < cfg.squadSize).sort((a, b) => a.playerCount - b.playerCount);
    if (!incomplete.length) break;
    let progressed = false;
    for (const t of incomplete) {
      const cap = maxAllowedBid(t, cfg, reservePrice);
      // Best legal player at base price; if none is affordable, the cheapest legal player at the reserve price.
      const choice = available.find((p) => canAcquire(t, p, cfg).ok && p.basePrice <= cap)
        || [...available].reverse().find((p) => canAcquire(t, p, cfg).ok);
      if (!choice) continue;
      const price = Math.min(choice.basePrice, cap);
      if (price <= 0) continue;
      await completeSale({ auctionId: auction.id, player: choice, auctionTeamId: t.id, price, cfg, via: 'SUPPLEMENTARY', message: `Supplementary allotment: ${choice.fullName} to ${t.name} for ₹${(price / 100).toFixed(2)} Cr.` });
      applyPurchase(t, choice, price);
      available.splice(available.indexOf(choice), 1);
      allotments.push({ teamId: t.id, playerId: choice.id, price });
      progressed = true;
    }
    if (!progressed) break;
  }
  await prisma.auctionPlayer.updateMany({ where: { auctionId: auction.id, status: 'PENDING' }, data: { status: 'UNSOLD' } });
  return allotments;
}

export async function closeRemainingLots(auctionId) {
  return prisma.auctionPlayer.updateMany({ where: { auctionId, status: 'PENDING' }, data: { status: 'UNSOLD' } });
}

async function loadSquads(auctionId) {
  return prisma.auctionTeam.findMany({ where: { auctionId }, include: { team: true, squad: { include: { player: true } } } });
}

/** Compute rankings + analysis + best XI for every team and persist them. Preserves user-customised XIs. */
export async function computeAndSaveRankings(auctionId) {
  const auction = await prisma.auction.findUnique({ where: { id: auctionId } });
  const cfg = auctionConfig(auction);
  const ats = await loadSquads(auctionId);
  const input = ats.map((at) => ({ auctionTeamId: at.id, name: at.team.name, squad: at.squad.map((sp) => ({ ...sp.player, price: sp.price })) }));
  const ranked = rankTeams(input, cfg.scoringWeights, cfg);
  const existingXI = await prisma.playingXI.findMany({ where: { auctionTeamId: { in: ats.map((a) => a.id) } } });
  const customById = new Map(existingXI.filter((x) => x.isCustom).map((x) => [x.auctionTeamId, x]));

  await prisma.$transaction(async (tx) => {
    await tx.teamRanking.deleteMany({ where: { auctionId } });
    await tx.teamAnalysis.deleteMany({ where: { auctionTeamId: { in: ats.map((a) => a.id) } } });
    for (const r of ranked) {
      await tx.teamRanking.create({ data: { auctionId, auctionTeamId: r.auctionTeamId, rank: r.rank, overall: r.overall, ...r.scores } });
      await tx.teamAnalysis.create({
        data: {
          auctionTeamId: r.auctionTeamId, strengths: JSON.stringify(r.strengths), weaknesses: JSON.stringify(r.weaknesses), explanation: r.explanation,
          details: JSON.stringify({ sub: r.sub, dataCompleteness: r.dataCompleteness, leagueAverage: r.leagueAverage, weights: cfg.scoringWeights }),
          mostExpensiveId: r.mostExpensive?.id ?? null, mostExpensivePrice: r.mostExpensive?.price ?? null,
          bestValueId: r.bestValue?.id ?? null, bestValuePrice: r.bestValue?.price ?? null,
        },
      });
      const xiData = { playerIds: JSON.stringify(r.bestXI.xi.map((p) => p.id)), captainId: r.bestXI.captainId, viceCaptainId: r.bestXI.viceCaptainId, strength: r.bestXI.strength, autoStrength: r.bestXI.strength, isCustom: false };
      const custom = customById.get(r.auctionTeamId);
      if (custom) await tx.playingXI.update({ where: { id: custom.id }, data: { autoStrength: r.bestXI.strength } });
      else await tx.playingXI.upsert({ where: { auctionTeamId: r.auctionTeamId }, update: xiData, create: { auctionTeamId: r.auctionTeamId, ...xiData } });
    }
  });
  return ranked;
}

/** Validate and save a user-edited XI for the human team. */
export async function saveCustomXI(auctionId, auctionTeamId, { playerIds, captainId, viceCaptainId }) {
  const at = await prisma.auctionTeam.findUnique({ where: { id: auctionTeamId }, include: { squad: { include: { player: true } }, playingXI: true } });
  if (!at || at.auctionId !== auctionId) throw new AppError(404, 'Team not found');
  const squad = new Map(at.squad.map((sp) => [sp.playerId, sp.player]));
  const ids = [...new Set((playerIds || []).map(Number))];
  if (ids.some((id) => !squad.has(id))) throw new AppError(400, 'Every XI player must belong to your squad');
  const players = ids.map((id) => squad.get(id));
  const issues = validateXI(players);
  if (issues.length) throw new AppError(400, issues.join('. '));
  if (!ids.includes(Number(captainId)) || !ids.includes(Number(viceCaptainId)) || Number(captainId) === Number(viceCaptainId)) throw new AppError(400, 'Captain and vice-captain must be two different players in the XI');
  const ordered = playerIds.map(Number).filter((id, i, a) => a.indexOf(id) === i).map((id) => squad.get(id));
  const strength = xiStrength(ordered);
  const autoStrength = at.playingXI?.autoStrength ?? generateBestXI([...squad.values()]).strength;
  return prisma.playingXI.upsert({
    where: { auctionTeamId },
    update: { playerIds: JSON.stringify(ordered.map((p) => p.id)), captainId: Number(captainId), viceCaptainId: Number(viceCaptainId), strength, isCustom: true },
    create: { auctionTeamId, playerIds: JSON.stringify(ordered.map((p) => p.id)), captainId: Number(captainId), viceCaptainId: Number(viceCaptainId), strength, autoStrength, isCustom: true },
  });
}

export async function resetXI(auctionTeamId) {
  const at = await prisma.auctionTeam.findUnique({ where: { id: auctionTeamId }, include: { squad: { include: { player: true } } } });
  const best = generateBestXI(at.squad.map((sp) => sp.player));
  return prisma.playingXI.upsert({
    where: { auctionTeamId },
    update: { playerIds: JSON.stringify(best.xi.map((p) => p.id)), captainId: best.captainId, viceCaptainId: best.viceCaptainId, strength: best.strength, autoStrength: best.strength, isCustom: false },
    create: { auctionTeamId, playerIds: JSON.stringify(best.xi.map((p) => p.id)), captainId: best.captainId, viceCaptainId: best.viceCaptainId, strength: best.strength, autoStrength: best.strength, isCustom: false },
  });
}

export { battingOrder };


// ---------------- Multiplayer rooms ----------------

/** True if the user plays in this auction (host or a player who joined a franchise). */
export async function participantTeam(auctionId, userId) {
  return prisma.auctionTeam.findFirst({ where: { auctionId, userId }, include: { team: true } });
}

export async function getRoom(code) {
  const auction = await prisma.auction.findUnique({
    where: { roomCode: String(code || '').toUpperCase() },
    include: { user: { select: { id: true, username: true } }, teams: { include: { team: true, user: { select: { id: true, username: true } } }, orderBy: { teamId: 'asc' } } },
  });
  if (!auction || !auction.isMultiplayer) throw new AppError(404, 'No room found with that code');
  return auction;
}

/** Claim a free franchise in a room. Only allowed before the auction starts. */
export async function joinRoom(userId, code, teamCode) {
  const room = await getRoom(code);
  if (room.status !== 'READY') throw new AppError(409, 'This auction has already started – you can only join before the host starts it');
  if (room.teams.some((t) => t.userId === userId)) throw new AppError(409, 'You have already joined this room');
  const target = room.teams.find((t) => t.team.code === teamCode);
  if (!target) throw new AppError(400, 'Unknown franchise');
  // Atomic claim: only succeeds if nobody took the team in the meantime.
  const res = await prisma.auctionTeam.updateMany({ where: { id: target.id, userId: null, isHuman: false }, data: { isHuman: true, userId } });
  if (res.count !== 1) throw new AppError(409, `${target.team.shortName} has just been taken – pick another franchise`);
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { username: true } });
  await addLog(room.id, 'SYSTEM', `${user.username} joined and controls ${target.team.name}.`);
  return { auctionId: room.id, auctionTeamId: target.id, username: user.username, teamName: target.team.name };
}

/** Leave a room before the start; the franchise goes back to an AI manager. The host cannot leave (delete instead). */
export async function leaveRoom(userId, code) {
  const room = await getRoom(code);
  if (room.userId === userId) throw new AppError(400, 'The host cannot leave – delete the auction instead');
  if (room.status !== 'READY') throw new AppError(409, 'The auction has started – your franchise stays yours');
  const mine = room.teams.find((t) => t.userId === userId);
  if (!mine) throw new AppError(404, 'You are not in this room');
  await prisma.auctionTeam.update({ where: { id: mine.id }, data: { isHuman: false, userId: null } });
  await addLog(room.id, 'SYSTEM', `A player left; ${mine.team.name} is back under AI control.`);
  return { auctionId: room.id, auctionTeamId: mine.id };
}
