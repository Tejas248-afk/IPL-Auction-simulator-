// Runs a complete auction instantly (all ten teams on AI) and prints a summary.
// Usage: node scripts/simulate.js [DIFFICULTY]
import bcrypt from 'bcryptjs';
import { prisma } from '../src/config/db.js';
import { createAuction } from '../src/auction/auctionService.js';
import { getRunner, dropRunner } from '../src/auction/auctionRunner.js';
import { formatCr } from '../src/utils/money.js';

const difficulty = process.argv[2] || 'MEDIUM';
const user = await prisma.user.upsert({ where: { username: 'simulator_bot' }, update: {}, create: { username: 'simulator_bot', passwordHash: await bcrypt.hash('simulator-bot-pw', 4) } });
const auction = await createAuction(user.id, { teamCode: 'RCB', difficulty, speed: 'FAST' });
const t0 = Date.now();
const runner = await getRunner(auction.id);
await runner.simulateToEnd();
dropRunner(auction.id);
console.log(`Simulated auction #${auction.id} (${difficulty}) in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
const teams = await prisma.auctionTeam.findMany({ where: { auctionId: auction.id }, include: { team: true, ranking: true, squad: { include: { player: true } } } });
teams.sort((a, b) => (a.ranking?.rank ?? 99) - (b.ranking?.rank ?? 99));
for (const t of teams) {
  const top = [...t.squad].sort((a, b) => b.price - a.price)[0];
  console.log(`#${t.ranking?.rank} ${t.team.shortName.padEnd(5)} score ${t.ranking?.overall.toFixed(1).padStart(5)} | players ${t.playerCount} (OS ${t.overseasCount}) | spent ${formatCr(t.spent).padStart(10)} | left ${formatCr(t.purse).padStart(9)} | top: ${top?.player.fullName} ${formatCr(top?.price)}`);
}
const lots = await prisma.auctionPlayer.groupBy({ by: ['status', 'soldVia'], where: { auctionId: auction.id }, _count: true });
console.log(lots.map((l) => `${l.status}/${l.soldVia ?? '-'}: ${l._count}`).join(', '));
const dup = await prisma.squadPlayer.groupBy({ by: ['playerId'], where: { auctionId: auction.id }, _count: true, having: { playerId: { _count: { gt: 1 } } } });
console.log('duplicate purchases:', dup.length);
await prisma.$disconnect();
