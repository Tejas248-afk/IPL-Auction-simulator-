import { PrismaClient } from '@prisma/client';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import { env } from './env.js';

function createClient() {
  const adapter = new PrismaBetterSqlite3({ url: `file:${env.dbFile}` });
  return new PrismaClient({ adapter });
}

// `prisma` is a live binding so the client can be re-created after a database restore.
export let prisma = createClient();

export async function reconnectPrisma() {
  try { await prisma.$disconnect(); } catch { /* ignore */ }
  prisma = createClient();
  return prisma;
}
