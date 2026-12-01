// End-to-end test: real HTTP server, Socket.IO, Prisma and a temporary SQLite database.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dbFile = path.join(os.tmpdir(), `ipl-test-${process.pid}-${Date.now()}.db`);
process.env.DATABASE_URL = `file:${dbFile}`;
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1234';
process.env.ADMIN_USERNAME = 'test_admin';
process.env.ADMIN_PASSWORD = 'admin-pass-123';
const childEnv = { ...process.env };
execFileSync('node', ['scripts/migrate.js'], { cwd: root, env: childEnv, stdio: 'pipe' });
execFileSync('node', ['prisma/seed.js'], { cwd: root, env: childEnv, stdio: 'pipe' });

const { createApp } = await import('../src/app.js');
const { initSocket } = await import('../src/socket/index.js');
const { prisma } = await import('../src/config/db.js');
const { dropRunner, dropAllRunners, getRunner } = await import('../src/auction/auctionRunner.js');
const svc = await import('../src/auction/auctionService.js');
const { io: ioClient } = await import('socket.io-client');

let server; let ioServer; let base; let token; let adminToken; let auctionId;

async function api(method, url, body, tk = token) {
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(tk ? { Authorization: `Bearer ${tk}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const ct = res.headers.get('content-type') || '';
  return { status: res.status, body: ct.includes('json') ? await res.json() : await res.text() };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

before(async () => {
  server = http.createServer(createApp());
  ioServer = initSocket(server);
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  dropAllRunners();
  await new Promise((r) => ioServer.close(() => r()));
  if (server.listening) await new Promise((r) => server.close(r));
  await prisma.$disconnect();
  for (const ext of ['', '-wal', '-shm', '-journal']) fs.rmSync(dbFile + ext, { force: true });
});

test('1-2. registration and login with validation', async () => {
  let r = await api('POST', '/api/auth/register', { username: 'ab', password: 'short', confirmPassword: 'x' });
  assert.equal(r.status, 400);
  r = await api('POST', '/api/auth/register', { username: 'player_one', password: 'password123', confirmPassword: 'password999' });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /match/i);
  r = await api('POST', '/api/auth/register', { username: 'player_one', password: 'password123', confirmPassword: 'password123' });
  assert.equal(r.status, 201);
  r = await api('POST', '/api/auth/register', { username: 'player_one', password: 'password123', confirmPassword: 'password123' });
  assert.equal(r.status, 409);
  r = await api('POST', '/api/auth/login', { username: 'player_one', password: 'wrong-password' });
  assert.equal(r.status, 401);
  r = await api('POST', '/api/auth/login', { username: 'player_one', password: 'password123' });
  assert.equal(r.status, 200);
  token = r.body.token;
  const user = await prisma.user.findUnique({ where: { username: 'player_one' } });
  assert.notEqual(user.passwordHash, 'password123');
  assert.match(user.passwordHash, /^\$2[aby]\$/);
  r = await api('GET', '/api/auth/me');
  assert.equal(r.body.user.username, 'player_one');
  r = await api('GET', '/api/auctions', null, null);
  assert.equal(r.status, 401);
});

test('3-6. team selection, auction creation, nine AI managers, player on the block', async () => {
  const teams = await api('GET', '/api/teams');
  assert.equal(teams.body.teams.length, 10);
  const r = await api('POST', '/api/auctions', { teamCode: 'RCB', difficulty: 'MEDIUM', speed: 'FAST', overrides: { countdownSeconds: 4 } });
  assert.equal(r.status, 201);
  auctionId = r.body.auction.id;
  const ats = await prisma.auctionTeam.findMany({ where: { auctionId } });
  assert.equal(ats.length, 10);
  assert.equal(ats.filter((t) => t.isHuman).length, 1);
  assert.equal(ats.filter((t) => !t.isHuman).length, 9);
  assert.ok(ats.every((t) => t.purse === 7500));
  const start = await api('POST', `/api/auctions/${auctionId}/actions/start`);
  assert.equal(start.status, 200);
  assert.equal(start.body.state.status, 'RUNNING');
  assert.ok(start.body.state.lot.player.fullName);
});

test('7-10. human bidding, AI counter-bids, countdown, socket updates', async () => {
  const socket = ioClient(base, { auth: { token }, transports: ['websocket'] });
  const states = [];
  socket.on('auction:state', (s) => states.push(s));
  try {
  await new Promise((res, rej) => socket.emit('auction:join', { auctionId }, (ack) => (ack.ok ? res() : rej(new Error(ack.error)))));
  // Human bid at the minimum next amount
  let st = (await api('GET', `/api/auctions/${auctionId}/state`)).body.state;
  const lotPlayer = st.lot.player.id;
  const bid = await api('POST', `/api/auctions/${auctionId}/actions/bid`, {});
  assert.equal(bid.status, 200, JSON.stringify(bid.body));
  // Bidding again while holding the highest bid is rejected
  const again = await api('POST', `/api/auctions/${auctionId}/actions/bid`, {});
  const myTeamId = st.participants[0].teamId;
  if (again.body.state?.lot?.currentBidderId === myTeamId) assert.equal(again.status, 400);
  // Invalid amount (below the minimum) is rejected
  const low = await api('POST', `/api/auctions/${auctionId}/actions/bid`, { amount: 5 });
  assert.equal(low.status, 400);
  // Wait for AI activity + countdown (a marquee bidding war can run for a while)
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline) {
    const l = await prisma.auctionPlayer.findFirst({ where: { auctionId, playerId: lotPlayer } });
    if (l.status !== 'PENDING') break;
    await sleep(500);
  }
  const bids = await prisma.bid.findMany({ where: { auctionId, playerId: lotPlayer } });
  assert.ok(bids.some((b) => !b.isAi), 'human bid persisted');
  assert.ok(bids.some((b) => b.isAi), 'AI managers bid');
  assert.ok(new Set(bids.map((b) => b.auctionTeamId)).size >= 2, 'multiple competing bidders');
  for (let i = 1; i < bids.length; i++) assert.ok(bids[i].amount > bids[i - 1].amount, 'bids strictly increase');
  const lot = await prisma.auctionPlayer.findFirst({ where: { auctionId, playerId: lotPlayer } });
  assert.equal(lot.status, 'SOLD', 'countdown expired and player sold');
  assert.ok(states.length > 3, 'socket received live state updates');
  assert.ok(states.some((s) => s.lot?.countdownMs != null));
  } finally { socket.close(); }
});

test('11-14. sold / unsold, purse deduction and squad update are consistent', async () => {
  await api('POST', `/api/auctions/${auctionId}/actions/pause`);
  const sold = await prisma.auctionPlayer.findMany({ where: { auctionId, status: 'SOLD' } });
  assert.ok(sold.length >= 1);
  for (const at of await prisma.auctionTeam.findMany({ where: { auctionId }, include: { squad: true } })) {
    const spent = at.squad.reduce((s, x) => s + x.price, 0);
    assert.equal(at.spent, spent);
    assert.equal(at.purse, 7500 - spent);
    assert.equal(at.playerCount, at.squad.length);
  }
});

test('15. a player can never be sold twice (concurrent sale attempts)', async () => {
  const lot = await prisma.auctionPlayer.findFirst({ where: { auctionId, status: 'PENDING' }, include: { player: true }, orderBy: { lotNumber: 'desc' } });
  const [a, b] = await prisma.auctionTeam.findMany({ where: { auctionId }, take: 2 });
  const cfg = svc.auctionConfig(await prisma.auction.findUnique({ where: { id: auctionId } }));
  const results = await Promise.allSettled([
    svc.completeSale({ auctionId, player: lot.player, auctionTeamId: a.id, price: lot.player.basePrice, cfg }),
    svc.completeSale({ auctionId, player: lot.player, auctionTeamId: b.id, price: lot.player.basePrice, cfg }),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(await prisma.squadPlayer.count({ where: { auctionId, playerId: lot.playerId } }), 1);
  // undo the manual sale so the auction can continue normally
  const sp = await prisma.squadPlayer.findFirst({ where: { auctionId, playerId: lot.playerId } });
  await prisma.squadPlayer.delete({ where: { id: sp.id } });
  await prisma.auctionTeam.update({ where: { id: sp.auctionTeamId }, data: { purse: { increment: sp.price }, spent: { decrement: sp.price }, playerCount: { decrement: 1 }, overseasCount: { decrement: lot.player.isOverseas ? 1 : 0 } } });
  await prisma.auctionPlayer.update({ where: { id: lot.id }, data: { status: 'PENDING', soldPrice: null, soldToId: null, soldVia: null } });
});

test('19. save and resume: state survives a runner restart', async () => {
  const before1 = (await api('GET', `/api/auctions/${auctionId}/state`)).body.state;
  dropRunner(auctionId); // simulate server restart / browser closed
  const after1 = (await api('GET', `/api/auctions/${auctionId}/state`)).body.state;
  assert.equal(after1.status, 'PAUSED');
  assert.equal(after1.progress.sold, before1.progress.sold);
  assert.deepEqual(after1.teams.map((t) => t.purse), before1.teams.map((t) => t.purse));
  if (before1.lot) assert.equal(after1.lot.player.id, before1.lot.player.id);
  const resumed = await api('POST', `/api/auctions/${auctionId}/actions/resume`);
  assert.equal(resumed.body.state.status, 'RUNNING');
});

test('16-18, 20-21. full auction: squads complete, limits respected, rankings + XI generated', async () => {
  const sim = await api('POST', `/api/auctions/${auctionId}/actions/simulate`);
  assert.equal(sim.status, 200);
  assert.equal(sim.body.state.status, 'COMPLETED');
  const ats = await prisma.auctionTeam.findMany({ where: { auctionId }, include: { squad: { include: { player: true } }, ranking: true, playingXI: true } });
  for (const at of ats) {
    assert.equal(at.squad.length, 20, 'squad complete');
    assert.ok(at.purse >= 0, 'no negative purse');
    const os = at.squad.filter((s) => s.player.isOverseas).length;
    assert.ok(os <= 8, 'overseas limit');
    assert.ok(20 - os >= 12, 'minimum Indians');
    assert.equal(at.overseasCount, os);
    assert.ok(at.ranking, 'ranking saved');
    assert.ok(at.playingXI, 'XI saved');
    assert.equal(JSON.parse(at.playingXI.playerIds).length, 11);
  }
  const ranks = ats.map((a) => a.ranking.rank).sort((x, y) => x - y);
  assert.deepEqual(ranks, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  const dup = await prisma.squadPlayer.groupBy({ by: ['playerId'], where: { auctionId }, _count: true });
  assert.ok(dup.every((d) => d._count === 1), 'no duplicate purchases');
  assert.equal(await prisma.squadPlayer.count({ where: { auctionId } }), 200);

  const res = await api('GET', `/api/auctions/${auctionId}/results`);
  assert.equal(res.status, 200);
  assert.equal(res.body.teams[0].ranking.rank, 1);
  assert.ok(res.body.teams[0].analysis.explanation.length > 50);
  assert.equal(res.body.leaderboards.mostExpensive.length, 10);
});

test('Manual playing XI edits are validated and re-scored', async () => {
  const human = await prisma.auctionTeam.findFirst({ where: { auctionId, isHuman: true } });
  const xi = (await api('GET', `/api/auctions/${auctionId}/xi/${human.id}`)).body;
  assert.equal(xi.xi.players.length, 11);
  const bad = await api('PUT', `/api/auctions/${auctionId}/xi/${human.id}`, { playerIds: xi.xi.players.slice(0, 10).map((p) => p.id), captainId: xi.xi.captainId, viceCaptainId: xi.xi.viceCaptainId });
  assert.equal(bad.status, 400);
  const benchPlayer = xi.squad.find((p) => !xi.xi.players.some((q) => q.id === p.id) && !p.isOverseas);
  const swapIdx = xi.xi.players.findIndex((p) => !p.isOverseas && p.role === benchPlayer.role && p.id !== xi.xi.captainId && p.id !== xi.xi.viceCaptainId);
  const ids = xi.xi.players.map((p) => p.id);
  if (swapIdx >= 0) ids[swapIdx] = benchPlayer.id;
  const ok = await api('PUT', `/api/auctions/${auctionId}/xi/${human.id}`, { playerIds: ids, captainId: xi.xi.captainId, viceCaptainId: xi.xi.viceCaptainId });
  if (ok.status === 200) {
    assert.equal(ok.body.xi.isCustom, true);
    assert.ok(typeof ok.body.xi.strength === 'number');
  } else assert.equal(ok.status, 400); // swap broke a rule – still validated server-side
  const ai = await prisma.auctionTeam.findFirst({ where: { auctionId, isHuman: false } });
  const forbidden = await api('PUT', `/api/auctions/${auctionId}/xi/${ai.id}`, { playerIds: ids, captainId: ids[0], viceCaptainId: ids[1] });
  assert.equal(forbidden.status, 403);
});

test('22. admin: protected routes, player editing, import/export, config validation', async () => {
  assert.equal((await api('GET', '/api/admin/dashboard')).status, 403);
  const login = await api('POST', '/api/auth/login', { username: 'test_admin', password: 'admin-pass-123' });
  adminToken = login.body.token;
  const dash = await api('GET', '/api/admin/dashboard', null, adminToken);
  assert.equal(dash.status, 200);
  assert.equal(dash.body.stats.players, 233);
  const kohli = await prisma.player.findUnique({ where: { fullName: 'Virat Kohli' } });
  const upd = await api('PUT', `/api/admin/players/${kohli.id}`, { iplMatches: '', statsSource: 'Test source', basePrice: 150, battingRating: 92 }, adminToken);
  assert.equal(upd.status, 200);
  assert.equal(upd.body.player.basePrice, 150);
  assert.equal(upd.body.player.statsSource, 'Test source');
  const badUpd = await api('PUT', `/api/admin/players/${kohli.id}`, { battingRating: 140 }, adminToken);
  assert.equal(badUpd.status, 400);
  const imp = await api('POST', '/api/admin/players/import', { players: [{ fullName: 'Test Import Player', country: 'India', role: 'BOWLER', bowlingType: 'PACE', bowlingRating: 61, battingRating: 10 }, { fullName: 'Broken Row', country: 'India', role: 'GOALKEEPER' }] }, adminToken);
  assert.equal(imp.status, 200);
  assert.equal(imp.body.report.created, 1);
  assert.equal(imp.body.report.failed.length, 1);
  const csv = await api('GET', '/api/admin/players/export?format=csv', null, adminToken);
  assert.match(csv.body.split('\n')[0], /^fullName,country/);
  const badCfg = await api('PUT', '/api/admin/config', { scoringWeights: { batting: 50, bowling: 25 } }, adminToken);
  assert.equal(badCfg.status, 400);
  const goodCfg = await api('PUT', '/api/admin/config', { countdownSeconds: 10, scoringWeights: { batting: 25, bowling: 25, allRounder: 15, wicketkeeping: 10, form: 10, balance: 10, bench: 5 } }, adminToken);
  assert.equal(goodCfg.status, 200);
  const infeasible = await api('PUT', '/api/admin/config', { overseasLimit: 2 }, adminToken);
  assert.equal(infeasible.status, 400);
  const backup = await fetch(`${base}/api/admin/backup`, { headers: { Authorization: `Bearer ${adminToken}` } });
  assert.equal(backup.status, 200);
  const buf = Buffer.from(await backup.arrayBuffer());
  assert.equal(buf.subarray(0, 15).toString(), 'SQLite format 3');
});

test('Multiplayer: create room, join with code, both players bid, host-only controls', async () => {
  // Second player
  await api('POST', '/api/auth/register', { username: 'player_two', password: 'password123', confirmPassword: 'password123' });
  const token2 = (await api('POST', '/api/auth/login', { username: 'player_two', password: 'password123' })).body.token;
  const created = await api('POST', '/api/auctions', { teamCode: 'CSK', multiplayer: true, speed: 'FAST', overrides: { countdownSeconds: 6 } });
  assert.equal(created.status, 201);
  const room = created.body.auction;
  assert.match(room.roomCode, /^[A-Z2-9]{6}$/);
  // Player two cannot see it before joining
  assert.equal((await api('GET', `/api/auctions/${room.id}/state`, null, token2)).status, 403);
  const info = await api('GET', `/api/rooms/${room.roomCode.toLowerCase()}`, null, token2);
  assert.equal(info.status, 200);
  assert.equal(info.body.room.teams.find((t) => t.team.code === 'CSK').available, false);
  assert.equal((await api('POST', `/api/rooms/${room.roomCode}/join`, { teamCode: 'CSK' }, token2)).status, 409); // host's team
  const join = await api('POST', `/api/rooms/${room.roomCode}/join`, { teamCode: 'MI' }, token2);
  assert.equal(join.status, 200, JSON.stringify(join.body));
  assert.equal((await api('POST', `/api/rooms/${room.roomCode}/join`, { teamCode: 'RR' }, token2)).status, 409); // only one franchise each
  // Player two sees the auction, but cannot start it
  const st2 = (await api('GET', `/api/auctions/${room.id}/state`, null, token2)).body.state;
  assert.equal(st2.participants.length, 2);
  assert.equal((await api('POST', `/api/auctions/${room.id}/actions/start`, {}, token2)).status, 403);
  // Both players receive live updates over the socket
  const s2 = ioClient(base, { auth: { token: token2 }, transports: ['websocket'] });
  const seen = [];
  s2.on('auction:event', (e) => seen.push(e));
  try {
  await new Promise((res, rej) => s2.emit('auction:join', { auctionId: room.id }, (ack) => (ack.ok ? res() : rej(new Error(ack.error)))));
  assert.equal((await api('POST', `/api/auctions/${room.id}/actions/start`)).status, 200);
  // Host bids, then player two outbids
  let b1 = await api('POST', `/api/auctions/${room.id}/actions/bid`, {});
  for (let i = 0; i < 10 && b1.status !== 200; i++) { await sleep(300); b1 = await api('POST', `/api/auctions/${room.id}/actions/bid`, {}); }
  assert.equal(b1.status, 200, JSON.stringify(b1.body));
  let b2 = await api('POST', `/api/auctions/${room.id}/actions/bid`, {}, token2);
  for (let i = 0; i < 10 && b2.status !== 200; i++) { await sleep(300); b2 = await api('POST', `/api/auctions/${room.id}/actions/bid`, {}, token2); }
  assert.equal(b2.status, 200, JSON.stringify(b2.body));
  await sleep(500);
  const humanBids = await prisma.bid.findMany({ where: { auctionId: room.id, isAi: false }, include: { auctionTeam: { include: { team: true } } } });
  assert.deepEqual([...new Set(humanBids.map((b) => b.auctionTeam.team.code))].sort(), ['CSK', 'MI']);
  assert.ok(seen.some((e) => e.type === 'BID' && e.username === 'player_two'), 'bid events carry the player name');
  // Joining after the start is refused
  await api('POST', '/api/auth/register', { username: 'player_three', password: 'password123', confirmPassword: 'password123' });
  const token3 = (await api('POST', '/api/auth/login', { username: 'player_three', password: 'password123' })).body.token;
  assert.equal((await api('POST', `/api/rooms/${room.roomCode}/join`, { teamCode: 'RR' }, token3)).status, 409);
  // Player two cannot simulate or delete; the host can simulate to the end
  assert.equal((await api('POST', `/api/auctions/${room.id}/actions/simulate`, {}, token2)).status, 403);
  assert.equal((await api('DELETE', `/api/auctions/${room.id}`, null, token2)).status, 403);
  const sim = await api('POST', `/api/auctions/${room.id}/actions/simulate`);
  assert.equal(sim.body.state.status, 'COMPLETED');
  const res2 = await api('GET', `/api/auctions/${room.id}/results`, null, token2);
  assert.equal(res2.body.teams.filter((t) => t.isMine).length, 1);
  assert.equal(res2.body.teams.find((t) => t.isMine).team.code, 'MI');
  const list2 = await api('GET', '/api/auctions', null, token2);
  assert.ok(list2.body.auctions.some((x) => x.id === room.id && x.humanTeam.code === 'MI' && !x.isHost));
  } finally { s2.close(); }
});

test('23. database persistence: data is on disk and readable by a fresh runner', async () => {
  dropAllRunners();
  const r = await getRunner(auctionId);
  assert.equal(r.status, 'COMPLETED');
  assert.ok(fs.statSync(dbFile).size > 100000);
  const hist = await api('GET', `/api/auctions/${auctionId}/history`);
  assert.ok(hist.body.logs.length > 10);
  assert.ok(hist.body.bidCount > 50);
});
