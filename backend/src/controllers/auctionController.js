import { prisma } from '../config/db.js';
import { AppError } from '../utils/errors.js';
import { createAuction, computeAndSaveRankings, saveCustomXI, resetXI, auctionConfig, getRoom, joinRoom, leaveRoom } from '../auction/auctionService.js';
import { runnerFor } from '../socket/hub.js';
import { dropRunner, peekRunner } from '../auction/auctionRunner.js';
import { roomFor } from '../socket/hub.js';
import { marketValue } from '../ai/aiManager.js';
import { xiStrength, validateXI } from '../rankings/squadScoring.js';
import { teamDto } from './catalogController.js';

const parse = (s, f = null) => { try { return JSON.parse(s); } catch { return f; } };

/** Loads an auction the user takes part in (host, a player who joined the room, or an admin). */
export async function loadOwned(req, include) {
  const id = Number(req.params.id);
  const auction = await prisma.auction.findUnique({ where: { id }, include });
  if (!auction) throw new AppError(404, 'Auction not found');
  if (auction.userId === req.user.id || req.user.role === 'ADMIN') return auction;
  const mine = await prisma.auctionTeam.count({ where: { auctionId: id, userId: req.user.id } });
  if (!mine) throw new AppError(403, 'You are not part of this auction');
  return auction;
}

const HOST_ONLY = new Set(['start', 'resume', 'pause', 'simulate', 'speed']);

export async function list(req, res) {
  const auctions = await prisma.auction.findMany({
    where: { OR: [{ userId: req.user.id }, { teams: { some: { userId: req.user.id } } }] }, orderBy: { updatedAt: 'desc' },
    include: { teams: { where: { userId: req.user.id }, include: { team: true, ranking: true } }, user: { select: { username: true } }, _count: { select: { squad: true } } },
  });
  res.json({
    auctions: auctions.map((a) => ({
      id: a.id, name: a.name, status: a.status, difficulty: a.difficulty, createdAt: a.createdAt, updatedAt: a.updatedAt, completedAt: a.completedAt,
      currentLot: a.currentLot, round: a.round, playersSold: a._count.squad, totalSlots: a.squadSize * 10,
      isMultiplayer: a.isMultiplayer, roomCode: a.roomCode, isHost: a.userId === req.user.id, hostName: a.user.username,
      humanTeam: a.teams[0] ? { ...teamDto(a.teams[0].team), purse: a.teams[0].purse, playerCount: a.teams[0].playerCount, rank: a.teams[0].ranking?.rank ?? null, overall: a.teams[0].ranking?.overall ?? null } : null,
    })),
  });
}

export async function create(req, res) {
  const { teamCode, difficulty, speed, name, overrides, multiplayer } = req.body;
  const auction = await createAuction(req.user.id, { teamCode, difficulty, speed, name, overrides, multiplayer });
  res.status(201).json({ auction });
}

export async function remove(req, res) {
  const a = await loadOwned(req);
  if (a.userId !== req.user.id && req.user.role !== 'ADMIN') throw new AppError(403, 'Only the host can delete this auction');
  dropRunner(a.id);
  await prisma.auction.delete({ where: { id: a.id } });
  res.json({ ok: true });
}

export async function state(req, res) {
  const a = await loadOwned(req);
  const runner = await runnerFor(a.id);
  res.json({ state: runner.snapshot() });
}

export async function command(req, res) {
  const a = await loadOwned(req);
  const { action } = req.params;
  if (HOST_ONLY.has(action) && a.userId !== req.user.id) throw new AppError(403, 'Only the host can do that');
  const runner = await runnerFor(a.id);
  let result = null;
  switch (action) {
    case 'start': case 'resume': await runner.start(); break;
    case 'pause': await runner.pause('Auction paused by the owner.'); break;
    case 'bid': result = await runner.humanBid(req.user.id, req.body.amount); break;
    case 'simulate': await runner.simulateToEnd(); break;
    case 'autopilot': await runner.setAutopilot(req.user.id, !!req.body.enabled); break;
    case 'speed': await runner.setSpeed(String(req.body.speed)); break;
    default: throw new AppError(400, 'Unknown action');
  }
  res.json({ ok: true, result, state: runner.snapshot() });
}

async function squadsFor(auctionId, userId) {
  const ats = await prisma.auctionTeam.findMany({
    where: { auctionId }, orderBy: { teamId: 'asc' },
    include: { team: true, ranking: true, user: { select: { username: true } }, squad: { include: { player: true }, orderBy: { price: 'desc' } } },
  });
  return ats.map((at) => ({
    auctionTeamId: at.id, team: teamDto(at.team), isHuman: at.isHuman, isMine: at.userId != null && at.userId === userId, owner: at.user?.username || null, purse: at.purse, spent: at.spent, playerCount: at.playerCount, overseasCount: at.overseasCount,
    rank: at.ranking?.rank ?? null, overall: at.ranking?.overall ?? null,
    squad: at.squad.map((sp) => ({ ...sp.player, price: sp.price, acquiredVia: sp.acquiredVia })),
  }));
}

export async function summary(req, res) {
  const a = await loadOwned(req);
  res.json({ auction: { ...a, bidIncrements: parse(a.bidIncrements), scoringWeights: parse(a.scoringWeights) }, teams: await squadsFor(a.id, req.user.id) });
}

export async function squads(req, res) {
  const a = await loadOwned(req);
  res.json({ auction: { id: a.id, name: a.name, status: a.status, squadSize: a.squadSize, overseasLimit: a.overseasLimit, startingPurse: a.startingPurse }, teams: await squadsFor(a.id, req.user.id) });
}

export async function results(req, res) {
  const a = await loadOwned(req);
  if (a.status !== 'COMPLETED') throw new AppError(400, 'Results are available once the auction is complete');
  let ats = await prisma.auctionTeam.findMany({ where: { auctionId: a.id }, include: { ranking: true } });
  if (ats.some((t) => !t.ranking)) await computeAndSaveRankings(a.id);
  const teams = await squadsFor(a.id, req.user.id);
  const details = await prisma.auctionTeam.findMany({ where: { auctionId: a.id }, include: { ranking: true, analysis: true, playingXI: true } });
  const byId = new Map(details.map((d) => [d.id, d]));
  const allPlayers = new Map(teams.flatMap((t) => t.squad.map((p) => [p.id, { ...p, teamShort: t.team.shortName, teamColor: t.team.primaryColor }])));
  const out = teams.map((t) => {
    const d = byId.get(t.auctionTeamId);
    const an = d.analysis;
    const xiIds = parse(d.playingXI?.playerIds, []);
    return {
      ...t, squad: undefined, squadCount: t.squad.length,
      ranking: d.ranking,
      analysis: an ? { strengths: parse(an.strengths, []), weaknesses: parse(an.weaknesses, []), explanation: an.explanation, details: parse(an.details, {}) } : null,
      mostExpensive: an?.mostExpensiveId ? { ...allPlayers.get(an.mostExpensiveId) } : null,
      bestValue: an?.bestValueId ? { ...allPlayers.get(an.bestValueId) } : null,
      xi: d.playingXI ? { players: xiIds.map((id) => allPlayers.get(id)).filter(Boolean), captainId: d.playingXI.captainId, viceCaptainId: d.playingXI.viceCaptainId, strength: d.playingXI.strength, autoStrength: d.playingXI.autoStrength, isCustom: d.playingXI.isCustom } : null,
    };
  }).sort((x, y) => (x.ranking?.rank ?? 99) - (y.ranking?.rank ?? 99));

  const purchases = [...allPlayers.values()].filter((p) => p.price > 0);
  const leaderboards = {
    mostExpensive: [...purchases].sort((x, y) => y.price - x.price).slice(0, 10),
    bestValue: [...purchases].map((p) => ({ ...p, valueIndex: Math.round((marketValue(p.overallRating) / p.price) * 100) / 100 })).sort((x, y) => y.valueIndex - x.valueIndex).slice(0, 10),
    highestSpending: [...teams].sort((x, y) => y.spent - x.spent).map((t) => ({ auctionTeamId: t.auctionTeamId, team: t.team, spent: t.spent })),
    remainingPurse: [...teams].sort((x, y) => y.purse - x.purse).map((t) => ({ auctionTeamId: t.auctionTeamId, team: t.team, purse: t.purse })),
    teamStrength: out.map((t) => ({ auctionTeamId: t.auctionTeamId, team: t.team, overall: t.ranking?.overall, xiStrength: t.xi?.strength })),
  };
  res.json({ auction: { id: a.id, name: a.name, status: a.status, completedAt: a.completedAt, scoringWeights: parse(a.scoringWeights) }, teams: out, leaderboards });
}

export async function recalc(req, res) {
  const a = await loadOwned(req);
  if (a.status !== 'COMPLETED') throw new AppError(400, 'Auction not complete');
  await computeAndSaveRankings(a.id);
  res.json({ ok: true });
}

export async function history(req, res) {
  const a = await loadOwned(req);
  const [logs, lots, bidCount] = await Promise.all([
    prisma.auctionLog.findMany({ where: { auctionId: a.id }, orderBy: { id: 'desc' }, take: 500 }),
    prisma.auctionPlayer.findMany({ where: { auctionId: a.id }, include: { player: { select: { id: true, fullName: true, role: true, country: true, basePrice: true, isOverseas: true } } }, orderBy: { lotNumber: 'asc' } }),
    prisma.bid.count({ where: { auctionId: a.id } }),
  ]);
  const ats = await prisma.auctionTeam.findMany({ where: { auctionId: a.id }, include: { team: true } });
  const teamById = new Map(ats.map((t) => [t.id, { shortName: t.team.shortName, primaryColor: t.team.primaryColor }]));
  res.json({ auction: { id: a.id, name: a.name, status: a.status }, logs, bidCount, lots: lots.map((l) => ({ ...l, soldTo: l.soldToId ? teamById.get(l.soldToId) : null })) });
}

export async function lotBids(req, res) {
  const a = await loadOwned(req);
  const bids = await prisma.bid.findMany({ where: { auctionId: a.id, playerId: Number(req.params.playerId) }, orderBy: { id: 'asc' }, include: { auctionTeam: { include: { team: true } } } });
  res.json({ bids: bids.map((b) => ({ amount: b.amount, isAi: b.isAi, team: b.auctionTeam.team.shortName, at: b.createdAt })) });
}

async function xiPayload(a, atId, userId) {
  const at = await prisma.auctionTeam.findUnique({ where: { id: atId }, include: { team: true, user: { select: { username: true } }, playingXI: true, squad: { include: { player: true } } } });
  if (!at || at.auctionId !== a.id) throw new AppError(404, 'Team not found in this auction');
  const squad = at.squad.map((sp) => ({ ...sp.player, price: sp.price }));
  const byId = new Map(squad.map((p) => [p.id, p]));
  const ids = parse(at.playingXI?.playerIds, []);
  return {
    auctionTeamId: at.id, team: teamDto(at.team), isHuman: at.isHuman, isMine: at.userId === userId, owner: at.user?.username || null, squad,
    xi: at.playingXI ? { players: ids.map((id) => byId.get(id)).filter(Boolean), captainId: at.playingXI.captainId, viceCaptainId: at.playingXI.viceCaptainId, strength: at.playingXI.strength, autoStrength: at.playingXI.autoStrength, isCustom: at.playingXI.isCustom } : null,
  };
}

export async function getXI(req, res) {
  const a = await loadOwned(req);
  if (a.status !== 'COMPLETED') throw new AppError(400, 'Playing XIs are generated after the auction is complete');
  res.json(await xiPayload(a, Number(req.params.atId), req.user.id));
}

export async function previewXI(req, res) {
  const a = await loadOwned(req);
  const payload = await xiPayload(a, Number(req.params.atId), req.user.id);
  const byId = new Map(payload.squad.map((p) => [p.id, p]));
  const players = (req.body.playerIds || []).map(Number).map((id) => byId.get(id)).filter(Boolean);
  res.json({ strength: players.length ? xiStrength(players) : 0, issues: validateXI(players) });
}

export async function updateXI(req, res) {
  const a = await loadOwned(req);
  if (a.status !== 'COMPLETED') throw new AppError(400, 'Auction not complete');
  const atId = Number(req.params.atId);
  const at = await prisma.auctionTeam.findUnique({ where: { id: atId } });
  if (!at || at.auctionId !== a.id || at.userId !== req.user.id) throw new AppError(403, 'You can only edit your own franchise\'s XI');
  await saveCustomXI(a.id, atId, req.body);
  res.json(await xiPayload(a, atId, req.user.id));
}

export async function resetTeamXI(req, res) {
  const a = await loadOwned(req);
  const atId = Number(req.params.atId);
  const at = await prisma.auctionTeam.findUnique({ where: { id: atId } });
  if (!at || at.auctionId !== a.id || at.userId !== req.user.id) throw new AppError(403, 'You can only reset your own XI');
  await resetXI(atId);
  res.json(await xiPayload(a, atId, req.user.id));
}

// ---------------- Rooms ----------------
function roomDto(room, userId) {
  return {
    code: room.roomCode, auctionId: room.id, name: room.name, status: room.status, difficulty: room.difficulty, speed: room.speed, host: room.user.username, isHost: room.userId === userId,
    startingPurse: room.startingPurse, squadSize: room.squadSize,
    teams: room.teams.map((t) => ({ auctionTeamId: t.id, team: teamDto(t.team), owner: t.user?.username || null, isMine: t.userId === userId, available: !t.userId && !t.isHuman })),
    joined: room.teams.some((t) => t.userId === userId),
  };
}

export async function roomInfo(req, res) {
  res.json({ room: roomDto(await getRoom(req.params.code), req.user.id) });
}

export async function roomJoin(req, res) {
  const r = await joinRoom(req.user.id, req.params.code, req.body.teamCode);
  const runner = peekRunner(r.auctionId);
  if (runner) await runner.setHuman(r.auctionTeamId, { isHuman: true, userId: req.user.id, username: r.username });
  res.json({ ok: true, auctionId: r.auctionId, room: roomDto(await getRoom(req.params.code), req.user.id) });
}

export async function roomLeave(req, res) {
  const r = await leaveRoom(req.user.id, req.params.code);
  const runner = peekRunner(r.auctionId);
  if (runner) await runner.setHuman(r.auctionTeamId, { isHuman: false });
  res.json({ ok: true });
}

export const _internal = { auctionConfig, peekRunner, roomFor };
