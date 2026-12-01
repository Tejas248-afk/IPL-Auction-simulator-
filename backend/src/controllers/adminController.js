import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import Database from 'better-sqlite3';
import { prisma, reconnectPrisma } from '../config/db.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';
import { parseCsv, toCsv } from '../utils/csv.js';
import { normalisePlayerInput, finalisePlayer, computeOverall, CATEGORIES } from '../utils/playerUtils.js';
import { getGameConfig, checkFeasibility } from '../auction/auctionService.js';
import { dropAllRunners } from '../auction/auctionRunner.js';
import { teamDto } from './catalogController.js';

export const EXPORT_COLUMNS = ['fullName', 'country', 'nationality', 'dateOfBirth', 'role', 'battingStyle', 'bowlingStyle', 'bowlingType', 'battingPosition', 'isOverseas', 'isUncapped', 'category', 'basePrice', 'auctionOrder', 'imageUrl',
  'iplMatches', 'iplRuns', 'iplBattingAverage', 'iplStrikeRate', 'iplHighestScore', 'iplHundreds', 'iplFifties', 'iplWickets', 'iplBowlingAverage', 'iplEconomy', 'iplBestBowling', 'iplCatches', 'iplStumpings',
  'recentForm', 'statsSource', 'statsReferenceSeason', 'statsLastUpdated', 'statsVerified', 'battingRating', 'bowlingRating', 'keepingRating', 'fieldingRating', 'formRating', 'overallRating'];

export async function dashboard(_req, res) {
  const [users, players, auctions, completed, running, picks, recent] = await Promise.all([
    prisma.user.count(), prisma.player.count(), prisma.auction.count(), prisma.auction.count({ where: { status: 'COMPLETED' } }),
    prisma.auction.count({ where: { status: { in: ['RUNNING', 'PAUSED', 'READY'] } } }),
    prisma.auction.groupBy({ by: ['humanTeamCode'], _count: true }),
    prisma.auction.findMany({ orderBy: { createdAt: 'desc' }, take: 8, include: { user: { select: { username: true } } } }),
  ]);
  const teams = await prisma.team.findMany();
  const name = new Map(teams.map((t) => [t.code, t]));
  res.json({
    stats: { users, players, auctions, completed, inProgress: running },
    mostSelected: picks.map((p) => ({ code: p.humanTeamCode, count: p._count, team: name.get(p.humanTeamCode) ? teamDto(name.get(p.humanTeamCode)) : null })).sort((a, b) => b.count - a.count),
    recentAuctions: recent.map((a) => ({ id: a.id, name: a.name, status: a.status, user: a.user.username, team: a.humanTeamCode, createdAt: a.createdAt })),
  });
}

async function playerUsedInAuction(id) {
  return (await prisma.auctionPlayer.count({ where: { playerId: id, auction: { status: { not: 'COMPLETED' } } } })) > 0;
}

export async function createPlayer(req, res) {
  const { data, errors } = normalisePlayerInput(req.body);
  if (errors.length) throw new AppError(400, errors.join('; '));
  const max = await prisma.player.aggregate({ _max: { auctionOrder: true } });
  const player = await prisma.player.create({ data: finalisePlayer({ auctionOrder: (max._max.auctionOrder || 0) + 1, ...data }) });
  res.status(201).json({ player });
}

export async function updatePlayer(req, res) {
  const id = Number(req.params.id);
  const existing = await prisma.player.findUnique({ where: { id } });
  if (!existing) throw new AppError(404, 'Player not found');
  const { data, errors } = normalisePlayerInput(req.body, { partial: true });
  if (errors.length) throw new AppError(400, errors.join('; '));
  const merged = { ...existing, ...data };
  data.overallRating = computeOverall(merged);
  const player = await prisma.player.update({ where: { id }, data });
  res.json({ player, note: (await playerUsedInAuction(id)) ? 'Player is part of an unfinished auction; rating changes apply to valuations immediately.' : undefined });
}

export async function deletePlayer(req, res) {
  const id = Number(req.params.id);
  const used = await prisma.auctionPlayer.count({ where: { playerId: id } });
  if (used) throw new AppError(409, `Player appears in ${used} auction(s). Delete those auctions first to keep history consistent.`);
  await prisma.player.delete({ where: { id } });
  res.json({ ok: true });
}

/** Import players from JSON body ({players:[...]}) or an uploaded .csv/.json file. Upserts by fullName. */
export async function importPlayers(req, res) {
  let rows = [];
  if (req.file) {
    const text = req.file.buffer.toString('utf8');
    const isJson = req.file.originalname.toLowerCase().endsWith('.json') || text.trim().startsWith('[') || text.trim().startsWith('{');
    try { rows = isJson ? JSON.parse(text) : parseCsv(text); } catch { throw new AppError(400, 'Could not parse the uploaded file'); }
    if (!Array.isArray(rows) && Array.isArray(rows.players)) rows = rows.players;
  } else rows = Array.isArray(req.body) ? req.body : req.body.players;
  if (!Array.isArray(rows) || !rows.length) throw new AppError(400, 'No player rows found');
  if (rows.length > 2000) throw new AppError(400, 'Import is limited to 2000 rows');

  const report = { created: 0, updated: 0, failed: [] };
  const max = await prisma.player.aggregate({ _max: { auctionOrder: true } });
  let order = max._max.auctionOrder || 0;
  for (const [i, row] of rows.entries()) {
    const existing = row.fullName ? await prisma.player.findUnique({ where: { fullName: String(row.fullName).trim() } }) : null;
    const { data, errors } = normalisePlayerInput(row, { partial: !!existing });
    if (errors.length) { report.failed.push({ row: i + 1, name: row.fullName || '?', errors }); continue; }
    try {
      if (existing) {
        data.overallRating = computeOverall({ ...existing, ...data });
        await prisma.player.update({ where: { id: existing.id }, data }); report.updated++;
      } else {
        await prisma.player.create({ data: finalisePlayer({ auctionOrder: ++order, ...data }) }); report.created++;
      }
    } catch (e) { report.failed.push({ row: i + 1, name: row.fullName, errors: [e.message.split('\n').pop()] }); }
  }
  res.json({ report });
}

export async function exportPlayers(req, res) {
  const players = await prisma.player.findMany({ orderBy: { auctionOrder: 'asc' } });
  const stamp = new Date().toISOString().slice(0, 10);
  if (req.query.format === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="players-${stamp}.csv"`);
    return res.send(toCsv(players, EXPORT_COLUMNS));
  }
  res.setHeader('Content-Disposition', `attachment; filename="players-${stamp}.json"`);
  res.json({ exportedAt: new Date().toISOString(), players: players.map((p) => Object.fromEntries(EXPORT_COLUMNS.map((c) => [c, p[c]]))) });
}

export async function setOrder(req, res) {
  const ids = req.body.playerIds.map(Number);
  await prisma.$transaction(ids.map((id, i) => prisma.player.update({ where: { id }, data: { auctionOrder: i + 1 } })));
  res.json({ ok: true, count: ids.length });
}

export async function listTeams(_req, res) {
  res.json({ teams: (await prisma.team.findMany({ orderBy: { id: 'asc' } })).map(teamDto) });
}

export async function updateTeam(req, res) {
  const id = Number(req.params.id);
  const allowed = ['name', 'shortName', 'primaryColor', 'secondaryColor', 'description', 'logoUrl', 'homeGround'];
  const data = Object.fromEntries(Object.entries(req.body).filter(([k]) => allowed.includes(k)).map(([k, v]) => [k, v === '' && k === 'logoUrl' ? null : v]));
  const team = await prisma.team.update({ where: { id }, data });
  res.json({ team: teamDto(team) });
}

export async function getConfig(_req, res) {
  res.json({ config: await getGameConfig(), categories: CATEGORIES });
}

export async function updateConfig(req, res) {
  const b = req.body;
  const current = await getGameConfig();
  const next = { ...current };
  for (const k of ['startingPurse', 'squadSize', 'overseasLimit', 'minIndian', 'minBatters', 'minBowlers', 'minAllRounders', 'minWicketkeepers', 'countdownSeconds']) if (b[k] != null) next[k] = Number(b[k]);
  if (b.defaultDifficulty) next.defaultDifficulty = b.defaultDifficulty;
  if (b.bidIncrements) {
    const inc = b.bidIncrements.map((t) => ({ upTo: t.upTo == null || t.upTo === '' ? null : Number(t.upTo), step: Number(t.step) }));
    if (inc.some((t) => !(t.step > 0) || t.step % 5 !== 0)) throw new AppError(400, 'Every increment step must be a positive multiple of 5 lakhs (₹0.05 Cr)');
    if (inc[inc.length - 1].upTo != null) throw new AppError(400, 'The last increment tier must have no upper limit');
    for (let i = 1; i < inc.length; i++) if (inc[i - 1].upTo == null || (inc[i].upTo != null && inc[i].upTo <= inc[i - 1].upTo)) throw new AppError(400, 'Increment tiers must be in ascending order');
    next.bidIncrements = inc;
  }
  if (b.scoringWeights) {
    const keys = ['batting', 'bowling', 'allRounder', 'wicketkeeping', 'form', 'balance', 'bench'];
    const w = Object.fromEntries(keys.map((k) => [k, Number(b.scoringWeights[k] ?? 0)]));
    const sum = Object.values(w).reduce((s, x) => s + x, 0);
    if (Object.values(w).some((x) => x < 0 || !Number.isFinite(x)) || Math.round(sum) !== 100) throw new AppError(400, `Scoring weights must be non-negative and total 100 (currently ${sum})`);
    next.scoringWeights = w;
  }
  if (b.categoryOrder) {
    if (!Array.isArray(b.categoryOrder) || b.categoryOrder.some((c) => !CATEGORIES.includes(c))) throw new AppError(400, 'Invalid category order');
    next.categoryOrder = [...new Set([...b.categoryOrder, ...CATEGORIES])];
  }
  const players = await prisma.player.findMany({ select: { isOverseas: true, basePrice: true } });
  const issues = checkFeasibility(next, players);
  if (issues.length) throw new AppError(400, issues.join(' '));
  const saved = await prisma.gameConfig.update({
    where: { id: 1 },
    data: {
      startingPurse: next.startingPurse, squadSize: next.squadSize, overseasLimit: next.overseasLimit, minIndian: next.minIndian,
      minBatters: next.minBatters, minBowlers: next.minBowlers, minAllRounders: next.minAllRounders, minWicketkeepers: next.minWicketkeepers,
      countdownSeconds: next.countdownSeconds, defaultDifficulty: next.defaultDifficulty,
      bidIncrements: JSON.stringify(next.bidIncrements), scoringWeights: JSON.stringify(next.scoringWeights), categoryOrder: JSON.stringify(next.categoryOrder),
    },
  });
  res.json({ config: { ...saved, bidIncrements: next.bidIncrements, scoringWeights: next.scoringWeights, categoryOrder: next.categoryOrder }, note: 'New settings apply to auctions created from now on.' });
}

export async function logs(req, res) {
  const where = req.query.auctionId ? { auctionId: Number(req.query.auctionId) } : {};
  const items = await prisma.auctionLog.findMany({ where, orderBy: { id: 'desc' }, take: 300, include: { auction: { select: { name: true, user: { select: { username: true } } } } } });
  res.json({ logs: items.map((l) => ({ id: l.id, auctionId: l.auctionId, auctionName: l.auction.name, user: l.auction.user.username, type: l.type, message: l.message, createdAt: l.createdAt })) });
}

export async function backup(_req, res) {
  const tmp = path.join(os.tmpdir(), `ipl-auction-backup-${Date.now()}.db`);
  const db = new Database(env.dbFile, { readonly: true });
  try { await db.backup(tmp); } finally { db.close(); }
  res.download(tmp, `ipl-auction-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.db`, () => fs.rm(tmp, { force: true }, () => {}));
}

export async function restore(req, res) {
  if (!req.file) throw new AppError(400, 'Upload a .db backup file');
  const buf = req.file.buffer;
  if (buf.subarray(0, 16).toString('latin1') !== 'SQLite format 3\u0000') throw new AppError(400, 'File is not a SQLite database');
  const tmp = path.join(os.tmpdir(), `ipl-restore-${Date.now()}.db`);
  fs.writeFileSync(tmp, buf);
  try {
    const check = new Database(tmp, { readonly: true });
    const tables = new Set(check.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((t) => t.name));
    const admins = tables.has('User') ? check.prepare("SELECT COUNT(*) AS c FROM User WHERE role = 'ADMIN'").get().c : 0;
    check.close();
    for (const t of ['User', 'Player', 'Team', 'Auction', 'GameConfig']) if (!tables.has(t)) throw new AppError(400, `Backup is missing table "${t}"`);
    if (!admins) throw new AppError(400, 'Backup contains no admin account – restoring it would lock you out');
  } catch (e) { fs.rmSync(tmp, { force: true }); throw e instanceof AppError ? e : new AppError(400, 'Backup file could not be read'); }

  // Safety copy of the current database
  const backupsDir = path.join(env.backendRoot, 'data', 'backups');
  fs.mkdirSync(backupsDir, { recursive: true });
  const safety = path.join(backupsDir, `pre-restore-${Date.now()}.db`);
  const cur = new Database(env.dbFile, { readonly: true }); await cur.backup(safety); cur.close();

  dropAllRunners();
  await prisma.$disconnect();
  for (const ext of ['-wal', '-shm', '-journal']) fs.rmSync(env.dbFile + ext, { force: true });
  fs.copyFileSync(tmp, env.dbFile);
  fs.rmSync(tmp, { force: true });
  await reconnectPrisma();
  res.json({ ok: true, safetyCopy: path.basename(safety), message: 'Database restored. Users may need to sign in again.' });
}
