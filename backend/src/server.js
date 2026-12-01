import http from 'node:http';
import os from 'node:os';
import { env } from './config/env.js';
import { prisma } from './config/db.js';
import { createApp } from './app.js';
import { initSocket } from './socket/index.js';
import { logger } from './utils/logger.js';

const app = createApp();
const server = http.createServer(app);
initSocket(server);

// Faster, crash-safe SQLite writes (write-ahead log). Every bid is persisted, so this matters for smooth live auctions.
await prisma.$queryRawUnsafe('PRAGMA journal_mode = WAL;');
await prisma.$executeRawUnsafe('PRAGMA synchronous = NORMAL;');
// Wait up to 5 s for a lock instead of failing (e.g. when `npm run db:seed` runs while the server is up).
await prisma.$queryRawUnsafe('PRAGMA busy_timeout = 5000;');

// Never let one stray error take the whole server down mid-auction: log it and keep serving.
process.on('unhandledRejection', (err) => logger.error('Unhandled promise rejection:', err));
process.on('uncaughtException', (err) => logger.error('Uncaught exception:', err));

// Auctions that were RUNNING when the server stopped are resumed in a PAUSED state.
await prisma.auction.updateMany({ where: { status: 'RUNNING' }, data: { status: 'PAUSED' } });

server.listen(env.port, () => {
  logger.info(`IPL Auction API listening on http://localhost:${env.port}`);
  // Addresses friends on the same Wi-Fi/LAN can open for multiplayer (production mode serves the app on this port)
  const lan = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => `http://${i.address}:${env.port}`);
  if (lan.length) logger.info(`On your network: ${lan.join('  ')}`);
});

const shutdown = async () => { server.close(); await prisma.$disconnect(); process.exit(0); };
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
