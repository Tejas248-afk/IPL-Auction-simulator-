import { Server } from 'socket.io';
import { prisma } from '../config/db.js';
import { env } from '../config/env.js';
import { userFromToken } from '../middleware/auth.js';
import { setIo, roomFor, runnerFor, roomSize } from './hub.js';
import { peekRunner } from '../auction/auctionRunner.js';
import { logger } from '../utils/logger.js';
import { setSeasonEmitter, seasonRoom } from '../season/seasonService.js';

export function initSocket(httpServer) {
  const io = new Server(httpServer, { cors: { origin: env.clientOrigin, credentials: true } });
  setIo(io);
  setSeasonEmitter((room, event, payload) => io.to(room).emit(event, payload));

  io.use(async (socket, next) => {
    try {
      socket.user = await userFromToken(socket.handshake.auth?.token);
      next();
    } catch { next(new Error('Unauthorized')); }
  });

  io.on('connection', (socket) => {
    socket.on('auction:join', async ({ auctionId } = {}, ack) => {
      try {
        const id = Number(auctionId);
        const a = await prisma.auction.findUnique({ where: { id }, select: { userId: true } });
        const player = a && (a.userId === socket.user.id || socket.user.role === 'ADMIN' || (await prisma.auctionTeam.count({ where: { auctionId: id, userId: socket.user.id } })) > 0);
        if (!player) throw new Error('Auction not found');
        for (const room of socket.rooms) if (room.startsWith('auction:')) socket.leave(room);
        socket.join(roomFor(id));
        socket.data.auctionId = id;
        const runner = await runnerFor(id);
        socket.emit('auction:state', runner.snapshot());
        ack?.({ ok: true });
      } catch (e) { ack?.({ ok: false, error: e.message }); }
    });

    socket.on('auction:bid', async ({ amount } = {}, ack) => {
      try {
        const id = socket.data.auctionId;
        if (!id) throw new Error('Join an auction first');
        const runner = await runnerFor(id);
        const result = await runner.humanBid(socket.user.id, amount == null ? undefined : Number(amount));
        ack?.({ ok: true, result });
      } catch (e) { ack?.({ ok: false, error: e.message }); }
    });

    // Season mode: clients join the season room to receive live match balls and table updates.
    socket.on('season:join', async ({ seasonId } = {}, ack) => {
      try {
        const id = Number(seasonId);
        const s = await prisma.season.findUnique({ where: { id }, select: { auction: { select: { userId: true, teams: { select: { userId: true } } } } } });
        const ok = s && (s.auction.userId === socket.user.id || socket.user.role === 'ADMIN' || s.auction.teams.some((t) => t.userId === socket.user.id));
        if (!ok) throw new Error('Season not found');
        socket.join(seasonRoom(id));
        ack?.({ ok: true });
      } catch (e) { ack?.({ ok: false, error: e.message }); }
    });
    socket.on('season:leave', ({ seasonId } = {}) => socket.leave(seasonRoom(Number(seasonId))));

    socket.on('auction:leave', ({ auctionId } = {}) => {
      const id = Number(auctionId) || socket.data.auctionId;
      if (!id) return;
      socket.leave(roomFor(id));
      if (socket.data.auctionId === id) socket.data.auctionId = null;
      scheduleAutoPause(id);
    });

    socket.on('disconnect', () => {
      if (socket.data.auctionId) scheduleAutoPause(socket.data.auctionId);
    });
  });
  return io;
}

// Auto-pause when nobody is watching, so AI managers don't keep buying in the owner's absence.
function scheduleAutoPause(id) {
  setTimeout(() => {
    const runner = peekRunner(id);
    if (runner && roomSize(id) === 0 && runner.status === 'RUNNING' && !runner.autopilot) {
      runner.pause('Auction auto-paused – the owner left the auction room. Resume any time.').catch((e) => logger.warn(e.message));
    }
  }, 4000);
}
