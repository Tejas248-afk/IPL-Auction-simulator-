
import http from 'node:http';
import os from 'node:os';

import { env } from './config/env.js';
import { prisma } from './config/db.js';
import { createApp } from './app.js';
import { initSocket } from './socket/index.js';
import { logger } from './utils/logger.js';

const app = createApp();
const server = http.createServer(app);

// Initialize Socket.IO
initSocket(server);

// SQLite configuration
await prisma.$queryRawUnsafe('PRAGMA journal_mode = WAL;');
await prisma.$executeRawUnsafe('PRAGMA synchronous = NORMAL;');
await prisma.$queryRawUnsafe('PRAGMA busy_timeout = 5000;');

// Error handling
process.on('unhandledRejection', (err) => {
  logger.error('Unhandled promise rejection:', err);
});

process.on('uncaughtException', (err) => {
  logger.error('Uncaught exception:', err);
});

// Pause running auctions after server restart
await prisma.auction.updateMany({
  where: { status: 'RUNNING' },
  data: { status: 'PAUSED' }
});

// Start server
server.listen(env.port, '0.0.0.0', () => {
  logger.info(`IPL Auction API listening on port ${env.port}`);

  const lan = Object.values(os.networkInterfaces())
    .flat()
    .filter(
      (i) => i && i.family === 'IPv4' && !i.internal
    )
    .map((i) => `http://${i.address}:${env.port}`);

  if (lan.length) {
    logger.info(`On your network: ${lan.join('  ')}`);
  }
});

// Graceful shutdown
const shutdown = async () => {
  logger.info('Shutting down server...');

  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
