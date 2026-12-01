// Seeds teams, players, default configuration and (optionally) the admin account.
// Safe to re-run: teams/players are upserted by unique key; existing auction data is untouched.
import bcrypt from 'bcryptjs';
import { prisma } from '../src/config/db.js';
import { TEAMS } from '../data/teams.js';
import { PLAYERS } from '../data/players.js';
import { playerFromTuple } from '../src/utils/playerUtils.js';
import { DEFAULT_CONFIG, DEFAULT_CATEGORY_ORDER } from '../src/config/defaults.js';
import fs from 'node:fs';

// Real IPL statistics computed from Cricsheet (https://cricsheet.org, ODC-BY) – see data/player-stats.json
const statsFile = new URL('../data/player-stats.json', import.meta.url);
const STATS = fs.existsSync(statsFile) ? JSON.parse(fs.readFileSync(statsFile, 'utf8')).players : {};
if (!Object.keys(STATS).length) {
  console.warn('\n⚠️  backend/data/player-stats.json not found – players will be seeded WITHOUT IPL statistics.');
  console.warn('   Copy player-stats.json into backend/data/ and run `npm run db:seed` again.\n');
}

async function main() {
  for (const t of TEAMS) {
    const data = { ...t, personality: JSON.stringify(t.personality) };
    await prisma.team.upsert({ where: { code: t.code }, update: data, create: data });
  }
  const records = PLAYERS.map((t) => ({ ...playerFromTuple(t), ...(STATS[t[0]] || {}) }));
  // Default auction order: by category order, then by rating (desc)
  records.sort((a, b) => DEFAULT_CATEGORY_ORDER.indexOf(a.category) - DEFAULT_CATEGORY_ORDER.indexOf(b.category) || b.overallRating - a.overallRating);
  records.forEach((r, i) => { r.auctionOrder = i + 1; });
  for (const r of records) {
    await prisma.player.upsert({ where: { fullName: r.fullName }, update: r, create: r });
  }
  await prisma.gameConfig.upsert({ where: { id: 1 }, update: {}, create: { id: 1, ...DEFAULT_CONFIG } });

  if (process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD) {
    if (process.env.ADMIN_PASSWORD.length < 8) throw new Error('ADMIN_PASSWORD must be at least 8 characters');
    const passwordHash = await bcrypt.hash(process.env.ADMIN_PASSWORD, 12);
    const user = await prisma.user.upsert({
      where: { username: process.env.ADMIN_USERNAME },
      update: { role: 'ADMIN' },
      create: { username: process.env.ADMIN_USERNAME, passwordHash, role: 'ADMIN' },
    });
    await prisma.admin.upsert({ where: { userId: user.id }, update: {}, create: { userId: user.id } });
    console.log(`Admin "${process.env.ADMIN_USERNAME}" is ready.`);
  } else {
    console.log('ADMIN_USERNAME/ADMIN_PASSWORD not set – skipping admin creation (run `npm run create-admin` later).');
  }
  console.log(`Seeded ${TEAMS.length} teams and ${records.length} players (${records.filter((r) => r.statsVerified).length} with Cricsheet IPL statistics).`);
}

main().then(() => prisma.$disconnect()).catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
