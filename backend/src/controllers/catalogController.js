import { prisma } from '../config/db.js';
import { AppError } from '../utils/errors.js';
import { getGameConfig } from '../auction/auctionService.js';
import { DIFFICULTY } from '../ai/aiManager.js';

const parse = (s) => { try { return JSON.parse(s); } catch { return null; } };
export const teamDto = (t) => ({ ...t, personality: parse(t.personality) });

export async function listTeams(_req, res) {
  const teams = await prisma.team.findMany({ orderBy: { id: 'asc' } });
  res.json({ teams: teams.map(teamDto) });
}

const SORTS = { rating: { overallRating: 'desc' }, name: { fullName: 'asc' }, price: { basePrice: 'desc' }, order: { auctionOrder: 'asc' } };

export async function listPlayers(req, res) {
  const { q, role, category, overseas, uncapped, sort = 'rating', bowlingType } = req.query;
  const where = {};
  if (q) where.fullName = { contains: String(q).slice(0, 50) };
  if (role) where.role = String(role);
  if (category) where.category = String(category);
  if (bowlingType) where.bowlingType = String(bowlingType);
  if (overseas === 'true' || overseas === 'false') where.isOverseas = overseas === 'true';
  if (uncapped === 'true' || uncapped === 'false') where.isUncapped = uncapped === 'true';
  const players = await prisma.player.findMany({ where, orderBy: SORTS[sort] || SORTS.rating });
  res.json({ players, total: players.length });
}

export async function getPlayer(req, res) {
  const id = Number(req.params.id);
  const player = await prisma.player.findUnique({ where: { id } });
  if (!player) throw new AppError(404, 'Player not found');
  const purchases = await prisma.squadPlayer.findMany({
    where: { playerId: id, auction: { userId: req.user.id } },
    include: { auctionTeam: { include: { team: true } }, auction: { select: { id: true, name: true } } }, orderBy: { id: 'desc' }, take: 10,
  });
  res.json({ player, purchases: purchases.map((p) => ({ auctionId: p.auction.id, auctionName: p.auction.name, team: p.auctionTeam.team.shortName, price: p.price })) });
}

export async function publicConfig(_req, res) {
  const cfg = await getGameConfig();
  res.json({ config: cfg, difficulties: Object.entries(DIFFICULTY).map(([key, d]) => ({ key, label: d.label })) });
}
