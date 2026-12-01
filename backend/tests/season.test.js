// Season mode end-to-end: HTTP + Socket.IO + Prisma on a temporary database.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dbFile = path.join(os.tmpdir(), `ipl-season-${process.pid}-${Date.now()}.db`);
process.env.DATABASE_URL = `file:${dbFile}`;
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1234';
process.env.ADMIN_USERNAME = 'test_admin';
process.env.ADMIN_PASSWORD = 'admin-pass-123';
execFileSync('node', ['scripts/migrate.js'], { cwd: root, env: { ...process.env }, stdio: 'pipe' });
execFileSync('node', ['prisma/seed.js'], { cwd: root, env: { ...process.env }, stdio: 'pipe' });

const { createApp } = await import('../src/app.js');
const { initSocket } = await import('../src/socket/index.js');
const { prisma } = await import('../src/config/db.js');
const { dropAllRunners } = await import('../src/auction/auctionRunner.js');
const { io: ioClient } = await import('socket.io-client');

let server; let ioServer; let base; let t1; let t2; let seasonId; let auctionId;
async function api(method, url, body, tk = t1) {
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(tk ? { Authorization: `Bearer ${tk}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
}
async function user(name) {
  await api('POST', '/api/auth/register', { username: name, password: 'password123', confirmPassword: 'password123' }, null);
  return (await api('POST', '/api/auth/login', { username: name, password: 'password123' }, null)).body.token;
}

before(async () => {
  server = http.createServer(createApp());
  ioServer = initSocket(server);
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
  t1 = await user('season_host');
  t2 = await user('season_guest');
});
after(async () => {
  dropAllRunners();
  await new Promise((r) => ioServer.close(() => r()));
  if (server.listening) await new Promise((r) => server.close(r));
  await prisma.$disconnect();
  for (const ext of ['', '-wal', '-shm', '-journal']) fs.rmSync(dbFile + ext, { force: true });
});

test('season: needs a completed auction, then creates 70 league fixtures', async () => {
  const a = await api('POST', '/api/auctions', { teamCode: 'RCB', speed: 'FAST' });
  auctionId = a.body.auction.id;
  const early = await api('POST', '/api/seasons', { auctionId });
  assert.equal(early.status, 409);
  const sim = await api('POST', `/api/auctions/${auctionId}/actions/simulate`);
  assert.equal(sim.body.state.status, 'COMPLETED');
  const s = await api('POST', '/api/seasons', { auctionId });
  assert.equal(s.status, 201, JSON.stringify(s.body));
  seasonId = s.body.seasonId;
  assert.equal((await api('POST', '/api/seasons', { auctionId })).body.seasonId, seasonId, 'returns the active season');
  const v = await api('GET', `/api/seasons/${seasonId}`);
  assert.equal(v.body.fixtures.length, 70);
  assert.equal(v.body.table.length, 10);
  assert.ok(v.body.myTeamId);
  assert.equal(v.body.sponsorOffers.length, 3);
  assert.equal(v.body.career.coins, 1000);
  // outsiders cannot see it
  assert.equal((await api('GET', `/api/seasons/${seasonId}`, null, t2)).status, 403);
});

test('season: sponsor, XI selection validation', async () => {
  assert.equal((await api('POST', `/api/seasons/${seasonId}/sponsor`, { sponsorId: 'BALANCED' })).status, 200);
  assert.equal((await api('POST', `/api/seasons/${seasonId}/sponsor`, { sponsorId: 'SAFE' })).status, 409);
  const sq = await api('GET', `/api/seasons/${seasonId}/squad`);
  assert.equal(sq.body.players.length, 20);
  assert.equal(sq.body.xi.length, 11);
  const bad = await api('PUT', `/api/seasons/${seasonId}/xi`, { playerIds: [...sq.body.xi.slice(0, 10), sq.body.xi[0]] });
  assert.equal(bad.status, 400);
  const ok = await api('PUT', `/api/seasons/${seasonId}/xi`, { playerIds: sq.body.xi, captainId: sq.body.xi[2] });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
});

test('season: sim to my match, then play it ball by ball / over by over / innings', async () => {
  const adv = await api('POST', `/api/seasons/${seasonId}/advance`, { mode: 'TO_MY_MATCH' });
  assert.equal(adv.status, 200);
  const v = await api('GET', `/api/seasons/${seasonId}`);
  const fid = v.body.myNextFixtureId;
  assert.equal(adv.body.stoppedAt, fid);
  const socket = ioClient(base, { auth: { token: t1 }, transports: ['websocket'] });
  const balls = [];
  socket.on('season:match', (m) => balls.push(...m.events));
  try {
    await new Promise((res, rej) => socket.emit('season:join', { seasonId }, (a) => (a.ok ? res() : rej(new Error(a.error)))));
    let m = await api('POST', `/api/seasons/${seasonId}/fixtures/${fid}/start`);
    assert.equal(m.status, 200, JSON.stringify(m.body));
    if (m.body.view.status === 'DONE') return; // washed out
    if (m.body.view.toss && !m.body.view.toss.decision) {
      m = await api('POST', `/api/seasons/${seasonId}/fixtures/${fid}/action`, { type: 'TOSS', decision: 'BAT' });
      assert.equal(m.status, 200, JSON.stringify(m.body));
    }
    const myKey = m.body.myKeys[0];
    let view = m.body.view;
    const inn = view.innings[view.current];
    if (inn.batKey === myKey) {
      assert.equal((await api('POST', `/api/seasons/${seasonId}/fixtures/${fid}/action`, { type: 'BAT_MODE', mode: 'ATTACK' })).status, 200);
      assert.equal((await api('POST', `/api/seasons/${seasonId}/fixtures/${fid}/action`, { type: 'BOWL', mode: 'ATTACK' })).status, 403);
    } else {
      const pick = view.live.eligibleBowlers[0];
      const r = await api('POST', `/api/seasons/${seasonId}/fixtures/${fid}/action`, { type: 'BOWL', bowlerId: pick, mode: 'DEFEND' });
      assert.equal(r.status, 200, JSON.stringify(r.body));
    }
    const b = await api('POST', `/api/seasons/${seasonId}/fixtures/${fid}/action`, { type: 'BALL' });
    assert.equal(b.status, 200);
    assert.equal(b.body.events.length, 1);
    const o = await api('POST', `/api/seasons/${seasonId}/fixtures/${fid}/action`, { type: 'OVER' });
    assert.ok(o.body.events.length >= 1);
    assert.ok(o.body.events.at(-1).overEnd || o.body.events.at(-1).inningsEnd);
    const i = await api('POST', `/api/seasons/${seasonId}/fixtures/${fid}/action`, { type: 'INNINGS' });
    assert.equal(i.status, 200);
    // resumable: reload from the database
    const g = await api('GET', `/api/seasons/${seasonId}/fixtures/${fid}`);
    view = g.body.view || g.body.summary?.view;
    assert.ok(view);
    if (!g.body.done) {
      const fin = await api('POST', `/api/seasons/${seasonId}/fixtures/${fid}/action`, { type: 'MATCH' });
      assert.equal(fin.body.done, true);
    }
    await new Promise((r) => setTimeout(r, 200));
    assert.ok(balls.length > 0, 'socket received ball events');
  } finally { socket.close(); }
  const after = await api('GET', `/api/seasons/${seasonId}/fixtures/${fid}`);
  assert.equal(after.body.done, true);
  assert.ok(after.body.summary.view.result.text);
  const stats = await prisma.playerMatchStat.count({ where: { fixtureId: fid } });
  assert.equal(stats, 22);
  const career = (await api('GET', '/api/seasons/career')).body.career;
  assert.equal(career.matches, 1);
  assert.ok(career.coins > 1000);
});

test('season: other users cannot act; host simulates to the end; playoffs, awards, career', async () => {
  // quick-sim the rest of my matches
  for (let i = 0; i < 20; i++) {
    const adv = await api('POST', `/api/seasons/${seasonId}/advance`, { mode: 'TO_MY_MATCH' });
    if (!adv.body.stoppedAt) break;
    const q = await api('POST', `/api/seasons/${seasonId}/fixtures/${adv.body.stoppedAt}/sim`);
    assert.equal(q.status, 200, JSON.stringify(q.body));
  }
  const v = await api('GET', `/api/seasons/${seasonId}`);
  assert.equal(v.body.season.status, 'COMPLETED');
  assert.ok(v.body.table.every((r) => r.played === 14));
  assert.equal(v.body.table.reduce((s, r) => s + r.won + r.noResult / 2, 0), 70);
  const stages = v.body.fixtures.map((f) => f.stage);
  assert.deepEqual(stages.slice(70), ['QUALIFIER1', 'ELIMINATOR', 'QUALIFIER2', 'FINAL']);
  const final = v.body.fixtures.at(-1);
  assert.equal(v.body.season.championTeamId, final.winnerTeamId);
  const aw = v.body.season.awards;
  for (const k of ['orangeCap', 'purpleCap', 'mvp', 'bestBuy', 'teamOfSeason', 'playerOfSeason']) assert.ok(aw[k], `award ${k}`);
  assert.equal(aw.teamOfSeason.length, 11);
  const career = (await api('GET', '/api/seasons/career')).body.career;
  assert.equal(career.seasons, 1);
  assert.equal(career.matches, 14 + v.body.fixtures.slice(70).filter((f) => f.homeTeamId === v.body.myTeamId || f.awayTeamId === v.body.myTeamId).length);
  assert.equal(career.history.length, 1);
  // upgrades
  const up = await api('POST', '/api/seasons/career/upgrade', { kind: 'training' });
  assert.equal(up.status, 200, JSON.stringify(up.body));
  assert.equal(up.body.career.trainingLevel, 1);
  // a new season can be started after the old one completes
  const s2 = await api('POST', '/api/seasons', { auctionId });
  assert.equal(s2.status, 201);
  assert.notEqual(s2.body.seasonId, seasonId);
});

test('season multiplayer: head-to-head match – each manager controls only their side', async () => {
  const created = await api('POST', '/api/auctions', { teamCode: 'CSK', multiplayer: true, speed: 'FAST' });
  const room = created.body.auction;
  assert.equal((await api('POST', `/api/rooms/${room.roomCode}/join`, { teamCode: 'MI' }, t2)).status, 200);
  await api('POST', `/api/auctions/${room.id}/actions/simulate`);
  const s = await api('POST', '/api/seasons', { auctionId: room.id }, t2);
  assert.equal(s.status, 403, 'only the host starts the season');
  const sid = (await api('POST', '/api/seasons', { auctionId: room.id })).body.seasonId;
  assert.equal((await api('POST', `/api/seasons/${sid}/advance`, {}, t2)).status, 403, 'guest cannot advance');
  const view = (await api('GET', `/api/seasons/${sid}`, null, t2)).body;
  const csk = view.table.find((r) => r.code === 'CSK').auctionTeamId;
  const mi = view.table.find((r) => r.code === 'MI').auctionTeamId;
  const h2h = view.fixtures.find((f) => [f.homeTeamId, f.awayTeamId].sort().join() === [csk, mi].sort().join());
  // get to the head-to-head fixture: host quick-sims every human match before it
  for (let i = 0; i < 80; i++) {
    const adv = await api('POST', `/api/seasons/${sid}/advance`, { mode: 'TO_MY_MATCH' });
    if (adv.body.stoppedAt === h2h.id || !adv.body.stoppedAt) break;
    await api('POST', `/api/seasons/${sid}/fixtures/${adv.body.stoppedAt}/sim`);
  }
  let m = await api('POST', `/api/seasons/${sid}/fixtures/${h2h.id}/start`, null, t2);
  assert.equal(m.status, 200, JSON.stringify(m.body));
  if (m.body.view.status === 'DONE') return;
  const tossWinner = m.body.view.toss.winner;
  const tokenOf = (key) => (m.body.view.teams[key].code === 'MI' ? t2 : t1);
  const other = (key) => (key === 'A' ? 'B' : 'A');
  assert.equal((await api('POST', `/api/seasons/${sid}/fixtures/${h2h.id}/action`, { type: 'TOSS', decision: 'BAT' }, tokenOf(other(tossWinner)))).status, 403);
  m = await api('POST', `/api/seasons/${sid}/fixtures/${h2h.id}/action`, { type: 'TOSS', decision: 'BAT' }, tokenOf(tossWinner));
  assert.equal(m.status, 200, JSON.stringify(m.body));
  const inn = m.body.view.innings[0];
  // batting manager cannot start the over before the bowling manager picks a bowler
  const early = await api('POST', `/api/seasons/${sid}/fixtures/${h2h.id}/action`, { type: 'BALL' }, tokenOf(inn.batKey));
  assert.equal(early.status, 409);
  assert.match(early.body.error, /pick a bowler/);
  assert.equal((await api('POST', `/api/seasons/${sid}/fixtures/${h2h.id}/action`, { type: 'BOWL', mode: 'ATTACK' }, tokenOf(inn.batKey))).status, 403);
  const pick = m.body.view.live.eligibleBowlers[0];
  assert.equal((await api('POST', `/api/seasons/${sid}/fixtures/${h2h.id}/action`, { type: 'BOWL', bowlerId: pick }, tokenOf(inn.bowlKey))).status, 200);
  const ball = await api('POST', `/api/seasons/${sid}/fixtures/${h2h.id}/action`, { type: 'BALL' }, tokenOf(inn.batKey));
  assert.equal(ball.status, 200);
  assert.equal(ball.body.events[0].bw, pick);
  // the guest cannot auto-simulate a head-to-head game; the host can
  assert.equal((await api('POST', `/api/seasons/${sid}/fixtures/${h2h.id}/action`, { type: 'MATCH' }, t2)).status, 403);
  const fin = await api('POST', `/api/seasons/${sid}/fixtures/${h2h.id}/action`, { type: 'MATCH' }, t1);
  assert.equal(fin.body.done, true);
});
