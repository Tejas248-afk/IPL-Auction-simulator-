// Server-side auction runner. The single source of truth for live auction state.
// One runner per active auction; all mutations are serialised through a promise queue.
import * as svc from './auctionService.js';
import { applyPurchase, canAcquire, maxAllowedBid, nextBidAmount, validateBid } from './rules.js';
import { chooseAiBid, NEUTRAL_PERSONALITY } from '../ai/aiManager.js';
import { lotOpenLine, bidLine, soldLine, unsoldLine } from '../ai/commentary.js';
import { formatCr } from '../utils/money.js';
import { logger } from '../utils/logger.js';
import { AppError } from '../utils/errors.js';

const SPEEDS = {
  NORMAL: { countdownFactor: 1, reaction: [900, 2400], resultPause: 2800, openGrace: 2500 },
  FAST: { countdownFactor: 0.5, reaction: [250, 800], resultPause: 1100, openGrace: 800 },
};
const TICK_MS = 150;
const MAX_ROUNDS = 2;

export class AuctionRunner {
  constructor(auctionId, { emit = () => {}, onCompleted = () => {} } = {}) {
    this.auctionId = auctionId;
    this.emitFn = emit;
    this.onCompleted = onCompleted;
    this.queue = Promise.resolve();
    this.timer = null;
    this.autopilotTeams = new Set(); // human teams currently handed to an AI manager
    this.commentary = [];
    this.lotBids = [];
    this.aiActivity = {};
    this.evalCache = new Map();
    this.phase = 'IDLE'; // IDLE | BIDDING | RESULT | DONE
    this.lastResult = null;
  }

  // ---------- lifecycle ----------
  async init() {
    const rt = await svc.loadRuntime(this.auctionId);
    Object.assign(this, { auction: rt.auction, cfg: rt.cfg, teams: rt.teams, reservePrice: rt.reservePrice });
    this.lots = rt.lots.map((l) => ({ lotNumber: l.lotNumber, status: l.status, round: l.round, player: l.player }));
    this.status = this.auction.status === 'RUNNING' ? 'PAUSED' : this.auction.status; // after restart, wait for the user
    if (this.status !== this.auction.status) await svc.updateAuctionState(this.auctionId, { status: this.status });
    this.round = this.auction.round;
    const cur = this.lots.find((l) => l.player.id === this.auction.currentPlayerId);
    if (cur && cur.status === 'PENDING' && this.auction.status !== 'COMPLETED') {
      this.current = { ...cur, basePrice: cur.player.basePrice, currentBid: this.auction.currentBid, currentBidderId: this.auction.currentBidderId, status: 'BIDDING' };
      this.phase = 'BIDDING';
      const bids = await import('../config/db.js').then(({ prisma }) => prisma.bid.findMany({ where: { auctionId: this.auctionId, playerId: cur.player.id }, orderBy: { id: 'asc' } }));
      this.lotBids = bids.map((b) => ({ teamId: b.auctionTeamId, amount: b.amount, isAi: b.isAi, at: b.createdAt.getTime?.() ?? Date.now() }));
    }
    if (this.status === 'COMPLETED') this.phase = 'DONE';
    return this;
  }

  enqueue(fn) {
    const run = this.queue.then(fn);
    this.queue = run.catch((e) => { if (!(e instanceof AppError)) logger.error('Runner error', e); });
    return run;
  }

  speed() { return SPEEDS[this.auction.speed] || SPEEDS.NORMAL; }
  countdownMs() { return Math.max(2000, Math.round(this.cfg.countdownSeconds * 1000 * this.speed().countdownFactor)); }
  reactionMs() {
    const [lo, hi] = this.speed().reaction;
    return Math.min(lo + Math.random() * (hi - lo), this.countdownMs() * 0.75);
  }

  startTimer() { if (!this.timer) this.timer = setInterval(() => this.enqueue(() => this.tick()).catch(() => {}), TICK_MS); }
  stopTimer() { if (this.timer) { clearInterval(this.timer); this.timer = null; } }
  dispose() { this.stopTimer(); if (this.pendingBroadcast) { clearImmediate(this.pendingBroadcast); this.pendingBroadcast = null; } }

  // ---------- public commands ----------
  start() {
    return this.enqueue(async () => {
      if (this.status === 'COMPLETED') throw new AppError(400, 'Auction already completed');
      if (this.status === 'RUNNING') return;
      this.status = 'RUNNING';
      await svc.updateAuctionState(this.auctionId, { status: 'RUNNING' });
      if (this.phase === 'BIDDING') {
        const now = Date.now();
        this.countdownEndsAt = now + this.countdownMs();
        this.aiNextAt = now + this.reactionMs();
        this.say(`Auction resumed. Bidding continues on ${this.current.player.fullName}.`);
      } else if (this.phase !== 'RESULT') {
        await svc.addLog(this.auctionId, 'SYSTEM', 'Auction started.');
        await this.openNextLot();
      }
      this.startTimer();
      this.broadcast();
    });
  }

  pause(reason = 'Auction paused.') {
    return this.enqueue(async () => {
      if (this.status !== 'RUNNING') return;
      this.status = 'PAUSED';
      this.stopTimer();
      if (this.phase === 'RESULT') await this.openNextLot(); // do not freeze on a result card
      await svc.updateAuctionState(this.auctionId, { status: 'PAUSED' });
      this.say(reason);
      this.broadcast();
    });
  }

  humanTeams() { return [...this.teams.values()].filter((t) => t.isHuman); }
  teamOfUser(userId) { return [...this.teams.values()].find((t) => t.isHuman && t.userId === userId) || null; }

  /** Keep the in-memory team in sync when a player joins or leaves a room. */
  setHuman(auctionTeamId, { isHuman, userId = null, username = null }) {
    return this.enqueue(async () => {
      const t = this.teams.get(auctionTeamId);
      if (!t) return;
      Object.assign(t, { isHuman, userId, username });
      if (!isHuman) this.autopilotTeams.delete(t.id);
      this.evalCache.clear();
      this.say(isHuman ? `${username} joined the room and controls ${t.name}.` : `${t.name} is back under AI control.`, 'SYSTEM');
      this.broadcast();
    });
  }

  setAutopilot(userId, enabled) {
    return this.enqueue(async () => {
      const team = this.teamOfUser(userId);
      if (!team) throw new AppError(403, 'You do not control a franchise in this auction');
      if (enabled) this.autopilotTeams.add(team.id); else this.autopilotTeams.delete(team.id);
      this.evalCache.clear();
      this.say(enabled ? `Autopilot ON – an AI manager is now bidding for ${team.shortName}.` : `Autopilot OFF – ${team.shortName} is back under ${team.username || 'human'} control.`);
      this.broadcast();
    });
  }

  setSpeed(speed) {
    return this.enqueue(async () => {
      if (!SPEEDS[speed]) throw new AppError(400, 'Invalid speed');
      this.auction.speed = speed;
      await svc.updateAuctionState(this.auctionId, { speed });
      this.broadcast();
    });
  }

  humanBid(userId, amount) {
    return this.enqueue(async () => {
      const team = this.teamOfUser(userId);
      if (!team) throw new AppError(403, 'You do not control a franchise in this auction');
      if (this.status !== 'RUNNING') throw new AppError(400, 'Auction is not running');
      if (this.phase !== 'BIDDING') throw new AppError(400, 'Wait for the next player');
      if (this.autopilotTeams.has(team.id)) throw new AppError(400, 'Turn autopilot off to bid manually');
      return this.placeBid(team, amount, false);
    });
  }

  /** Run the rest of the auction instantly (all teams on AI, no timers). Used by "Simulate to end" and tests. */
  simulateToEnd() {
    return this.enqueue(async () => {
      if (this.status === 'COMPLETED') return;
      this.stopTimer();
      for (const t of this.humanTeams()) this.autopilotTeams.add(t.id);
      this.status = 'RUNNING';
      await svc.updateAuctionState(this.auctionId, { status: 'RUNNING' });
      this.say('Simulating the rest of the auction…');
      this.broadcast();
      let guard = 0;
      while (this.status !== 'COMPLETED' && guard++ < 5000) {
        if (this.phase !== 'BIDDING') { await this.openNextLot(); continue; }
        let bids = 0;
        while (bids < 200) {
          const placed = await this.aiStep(true);
          if (!placed) break;
          bids++;
        }
        await this.closeLot();
      }
      this.broadcast();
    });
  }

  // ---------- engine ----------
  async tick() {
    if (this.status !== 'RUNNING') return;
    const now = Date.now();
    if (this.phase === 'RESULT') { if (now >= this.resultUntil) { await this.openNextLot(); this.broadcast(); } return; }
    if (this.phase !== 'BIDDING') return;
    if (now >= this.aiNextAt) {
      const placed = await this.aiStep(false);
      if (!placed) this.aiNextAt = now + 700 + Math.random() * 600;
    }
    if (Date.now() >= this.countdownEndsAt) await this.closeLot();
  }

  context(pending) {
    return { cfg: this.cfg, difficulty: this.auction.difficulty, auctionId: this.auctionId, pending, reservePrice: this.reservePrice, startPurse: this.cfg.startingPurse, cache: this.evalCache };
  }

  aiTeams() {
    return [...this.teams.values()].filter((t) => !t.isHuman || this.autopilotTeams.has(t.id)).map((t) => ({ team: t, personality: t.isHuman ? NEUTRAL_PERSONALITY : t.personality }));
  }

  async aiStep(instant) {
    const lot = this.current;
    if (!lot) return false;
    const pending = this.pendingPlayers;
    const choice = chooseAiBid(this.aiTeams(), lot.player, lot, this.context(pending), instant ? () => 0.5 : Math.random);
    if (!choice) {
      for (const { team } of this.aiTeams()) if (team.id !== lot.currentBidderId) this.aiActivity[team.id] = 'PASS';
      return false;
    }
    const team = this.teams.get(choice.teamId);
    try {
      await this.placeBid(team, choice.amount, true, instant);
      return true;
    } catch (e) {
      this.evalCache.delete(team.id);
      logger.warn('AI bid rejected', e.message);
      return false;
    }
  }

  async placeBid(team, amount, isAi, instant = false) {
    const lot = this.current;
    const check = validateBid({ team, player: lot.player, lot, amount, cfg: this.cfg, reservePrice: this.reservePrice });
    if (!check.ok) throw new AppError(400, check.reason);
    await svc.recordBid(this.auctionId, lot.player.id, team.id, check.amount, isAi);
    const previous = lot.currentBid;
    const isJump = check.amount > nextBidAmount(previous, lot.basePrice, this.cfg.bidIncrements); // more than the minimum raise
    lot.currentBid = check.amount;
    lot.currentBidderId = team.id;
    this.lotBids.push({ teamId: team.id, amount: check.amount, isAi, at: Date.now() });
    this.aiActivity = { [team.id]: 'BID' };
    if (!instant) {
      const now = Date.now();
      this.countdownEndsAt = now + this.countdownMs();
      this.aiNextAt = now + this.reactionMs();
      if (this.lotBids.length === 1 || this.lotBids.length % 3 === 0 || !isAi) this.say(bidLine(team.shortName, check.amount, this.lotBids.length, this.lotBids.length), 'BID');
      const bidders = new Set(this.lotBids.map((b) => b.teamId)).size;
      this.emit('auction:event', {
        type: 'BID', teamId: team.id, teamCode: team.code, teamShort: team.shortName, teamName: team.name, userId: isAi ? null : team.userId, username: isAi ? null : team.username,
        amount: check.amount, previous, isJump, basePrice: lot.basePrice, bidCount: this.lotBids.length, bidders, playerName: lot.player.fullName, isHuman: !isAi,
      });
      this.broadcast();
    }
    return { amount: check.amount };
  }

  get pendingPlayers() {
    return this.lots.filter((l) => l.status === 'PENDING' && (!this.current || l.player.id !== this.current.player.id)).map((l) => l.player);
  }

  allComplete() { return [...this.teams.values()].every((t) => t.playerCount >= this.cfg.squadSize); }

  async openNextLot() {
    this.current = null; this.lotBids = []; this.aiActivity = {}; this.evalCache.clear(); this.lastResult = null;
    while (true) {
      if (this.allComplete()) return this.finish();
      const next = this.lots.find((l) => l.status === 'PENDING');
      if (!next) {
        const incomplete = [...this.teams.values()].some((t) => t.playerCount < this.cfg.squadSize);
        const unsold = this.lots.filter((l) => l.status === 'UNSOLD');
        if (incomplete && unsold.length && this.round < MAX_ROUNDS) {
          this.round += 1;
          await svc.startAccelerationRound(this.auctionId, this.round);
          unsold.forEach((l) => { l.status = 'PENDING'; l.round = this.round; });
          this.say(`Accelerated round ${this.round} begins – ${unsold.length} unsold players return.`, 'SYSTEM');
          continue;
        }
        return this.finish();
      }
      // Skip players that no team can legally buy
      const eligible = [...this.teams.values()].some((t) => canAcquire(t, next.player, this.cfg).ok && maxAllowedBid(t, this.cfg, this.reservePrice) >= next.player.basePrice);
      if (!eligible) {
        next.status = 'UNSOLD';
        await svc.markUnsold(this.auctionId, next.player.id, `${next.player.fullName} skipped – no franchise can legally sign him.`);
        continue;
      }
      this.current = { ...next, basePrice: next.player.basePrice, currentBid: null, currentBidderId: null, status: 'BIDDING' };
      this.phase = 'BIDDING';
      await svc.updateAuctionState(this.auctionId, { currentLot: next.lotNumber, currentPlayerId: next.player.id, currentBid: null, currentBidderId: null, lotStatus: 'BIDDING', round: this.round });
      const now = Date.now();
      this.countdownEndsAt = now + this.countdownMs() + this.speed().openGrace;
      this.aiNextAt = now + this.speed().openGrace * 0.6 + this.reactionMs();
      const line = lotOpenLine(next.player, next.lotNumber, next.lotNumber);
      this.say(line, 'LOT');
      const pl = next.player;
      this.emit('auction:event', {
        type: 'LOT', playerId: pl.id, name: pl.fullName, nationality: pl.nationality, country: pl.country, role: pl.role, category: pl.category, basePrice: pl.basePrice, lotNumber: next.lotNumber,
        isOverseas: pl.isOverseas, isUncapped: pl.isUncapped, rating: pl.overallRating, bowlingType: pl.bowlingType,
        iplMatches: pl.iplMatches, iplRuns: pl.iplRuns, iplWickets: pl.iplWickets, iplStrikeRate: pl.iplStrikeRate, iplEconomy: pl.iplEconomy, recentForm: pl.recentForm, round: this.round,
      });
      return;
    }
  }

  async closeLot() {
    const lot = this.current;
    if (!lot) return;
    const entry = this.lots.find((l) => l.player.id === lot.player.id);
    if (lot.currentBidderId) {
      const team = this.teams.get(lot.currentBidderId);
      const msg = soldLine(lot.player, team.name, lot.currentBid, lot.lotNumber);
      try {
        await svc.completeSale({ auctionId: this.auctionId, player: lot.player, auctionTeamId: team.id, price: lot.currentBid, cfg: this.cfg, message: msg });
        applyPurchase(team, lot.player, lot.currentBid);
        entry.status = 'SOLD';
        this.lastResult = { type: 'SOLD', playerId: lot.player.id, playerName: lot.player.fullName, teamId: team.id, teamCode: team.code, teamName: team.name, teamShort: team.shortName, price: lot.currentBid,
          basePrice: lot.basePrice, bidCount: this.lotBids.length, bidders: new Set(this.lotBids.map((b) => b.teamId)).size, userId: team.isHuman ? team.userId : null, username: team.isHuman ? team.username : null, role: lot.player.role };
        this.say(msg, 'SOLD');
      } catch (e) {
        logger.warn('Sale failed, marking unsold:', e.message);
        await svc.markUnsold(this.auctionId, lot.player.id, `${lot.player.fullName} unsold (sale could not be validated).`);
        entry.status = 'UNSOLD';
        this.lastResult = { type: 'UNSOLD', playerId: lot.player.id, playerName: lot.player.fullName, basePrice: lot.basePrice };
      }
    } else {
      const msg = unsoldLine(lot.player, lot.lotNumber);
      await svc.markUnsold(this.auctionId, lot.player.id, msg);
      entry.status = 'UNSOLD';
      this.lastResult = { type: 'UNSOLD', playerId: lot.player.id, playerName: lot.player.fullName, basePrice: lot.basePrice };
      this.say(msg, 'UNSOLD');
    }
    this.phase = 'RESULT';
    this.resultUntil = Date.now() + this.speed().resultPause;
    this.emit('auction:event', { ...this.lastResult });
    this.broadcast();
  }

  async finish() {
    this.current = null;
    this.phase = 'DONE';
    this.stopTimer();
    if (!this.allComplete()) {
      const allot = await svc.supplementaryAllotment(this);
      if (allot.length) this.say(`${allot.length} supplementary allotment(s) made at base price to complete squads.`, 'SYSTEM');
    }
    for (const l of this.lots) if (l.status === 'PENDING') l.status = 'UNSOLD';
    await svc.closeRemainingLots(this.auctionId);
    await svc.updateAuctionState(this.auctionId, { status: 'COMPLETED', lotStatus: 'IDLE', currentPlayerId: null, currentBid: null, currentBidderId: null, completedAt: new Date() });
    this.status = 'COMPLETED';
    await svc.addLog(this.auctionId, 'SYSTEM', 'Auction completed. Squad rankings calculated.');
    await svc.computeAndSaveRankings(this.auctionId);
    this.say('The auction is complete! Rankings and best XIs are ready.', 'SYSTEM');
    this.emit('auction:event', { type: 'COMPLETED' });
    this.onCompleted(this.auctionId);
  }

  // ---------- output ----------
  say(text, type = 'INFO') {
    this.commentary.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, text, type, at: Date.now() });
    if (this.commentary.length > 40) this.commentary.shift();
  }

  emit(event, payload) { try { this.emitFn(event, payload); } catch (e) { logger.warn('emit failed', e.message); } }
  broadcast() {
    if (this.pendingBroadcast) return;
    this.pendingBroadcast = setImmediate(() => {
      this.pendingBroadcast = null;
      try { this.emit('auction:state', this.snapshot()); } catch (e) { logger.error('Snapshot failed', e); }
    });
  }

  snapshot() {
    const lot = this.current;
    const now = Date.now();
    const teams = [...this.teams.values()].map((t) => ({
      id: t.id, code: t.code, name: t.name, shortName: t.shortName, primaryColor: t.primaryColor, secondaryColor: t.secondaryColor, isHuman: t.isHuman,
      purse: t.purse, spent: t.spent, playerCount: t.playerCount, overseasCount: t.overseasCount, indianCount: t.indianCount, roleCounts: t.roleCounts,
      maxBid: maxAllowedBid(t, this.cfg, this.reservePrice), activity: this.aiActivity[t.id] || null, personality: t.personality?.label || null,
      userId: t.isHuman ? t.userId : null, username: t.isHuman ? t.username : null,
    }));
    // Per-player bidding panel for every human franchise; each client picks its own entry by team id.
    const humans = {};
    for (const h of this.humanTeams()) {
      const acq = lot ? canAcquire(h, lot.player, this.cfg) : { ok: false, reason: null };
      const min = lot ? nextBidAmount(lot.currentBid, lot.basePrice, this.cfg.bidIncrements) : null;
      const max = maxAllowedBid(h, this.cfg, this.reservePrice);
      const auto = this.autopilotTeams.has(h.id);
      humans[h.id] = {
        teamId: h.id, userId: h.userId, username: h.username, autopilot: auto, maxBid: max, nextBid: min,
        canBid: !!lot && !auto && this.phase === 'BIDDING' && this.status === 'RUNNING' && acq.ok && lot.currentBidderId !== h.id && min <= max,
        blockReason: !lot ? null : !acq.ok ? acq.reason : lot.currentBidderId === h.id ? 'You hold the highest bid' : min > max ? `Next bid exceeds your maximum (${formatCr(max)})` : null,
      };
    }
    const participants = this.humanTeams().map((t) => ({ teamId: t.id, userId: t.userId, username: t.username, code: t.code, shortName: t.shortName, isHost: t.userId === this.auction.userId }));
    const counts = { sold: 0, unsold: 0, pending: 0 };
    this.lots.forEach((l) => { counts[l.status.toLowerCase()] += 1; });
    return {
      auctionId: this.auctionId, name: this.auction.name, status: this.status, phase: this.phase, round: this.round, difficulty: this.auction.difficulty, speed: this.auction.speed,
      serverNow: now, isMultiplayer: this.auction.isMultiplayer, roomCode: this.auction.roomCode, hostUserId: this.auction.userId,
      participants, autopilotTeams: [...this.autopilotTeams],
      config: { squadSize: this.cfg.squadSize, overseasLimit: this.cfg.overseasLimit, minIndian: this.cfg.minIndian, startingPurse: this.cfg.startingPurse, countdownSeconds: this.cfg.countdownSeconds, bidIncrements: this.cfg.bidIncrements },
      lot: lot ? {
        lotNumber: lot.lotNumber, round: lot.round, player: lot.player, basePrice: lot.basePrice, currentBid: lot.currentBid, currentBidderId: lot.currentBidderId,
        nextBid: nextBidAmount(lot.currentBid, lot.basePrice, this.cfg.bidIncrements),
        countdownMs: this.status === 'RUNNING' && this.phase === 'BIDDING' ? Math.max(0, this.countdownEndsAt - now) : null, countdownTotalMs: this.countdownMs(),
        bids: this.lotBids.slice(-12).reverse(),
      } : null,
      lastResult: this.lastResult, totalLots: this.lots.length, progress: counts, teams, humans, commentary: [...this.commentary].reverse().slice(0, 25),
    };
  }
}

// ---------- registry ----------
const runners = new Map();
export async function getRunner(auctionId, hooks) {
  let r = runners.get(auctionId);
  if (!r) {
    r = new AuctionRunner(auctionId, hooks);
    runners.set(auctionId, r);
    try { await r.init(); } catch (e) { runners.delete(auctionId); throw e; }
  } else if (hooks?.emit) r.emitFn = hooks.emit;
  return r;
}
export function peekRunner(auctionId) { return runners.get(auctionId); }
export function dropRunner(auctionId) { const r = runners.get(auctionId); if (r) { r.dispose(); runners.delete(auctionId); } }
export function dropAllRunners() { for (const id of [...runners.keys()]) dropRunner(id); }
