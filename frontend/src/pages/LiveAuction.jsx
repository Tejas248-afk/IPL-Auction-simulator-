import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { AnimatePresence, motion } from 'framer-motion';
import { Pause, Play, Volume2, VolumeX, Bot, FastForward, Gauge, Trophy, Wifi, WifiOff, Gavel, Plane, Radio, Zap, Mic, MicOff, Users, Copy, Check, User, Languages } from 'lucide-react';
import { setLive } from '../features/auction/auctionSlice.js';
import { useAuctionSocket } from '../hooks/useAuctionSocket.js';
import { api, errMsg } from '../services/api.js';
import { Loading, Modal, Spinner } from '../components/ui.jsx';
import TeamBadge from '../components/TeamBadge.jsx';
import PlayerAvatar from '../components/PlayerAvatar.jsx';
import PlayerStats from '../components/PlayerStats.jsx';
import { formatCr, ROLE_LABEL, CATEGORY_LABEL, POSITION_LABEL, ratingColor, teamAccent } from '../utils/format.js';
import { sounds, isMuted, setMuted } from '../utils/sound.js';
import { say, isVoiceOn, setVoiceOn, voiceSupported, getLanguage, setLanguage, voiceName, stopSpeaking } from '../utils/voice.js';
import { createCommentator, welcomeLine } from '../utils/commentator.js';

/* ---------- Countdown: ticks on its own so the rest of the page does not re-render 10×/second ---------- */
const Countdown = memo(function Countdown({ countdownMs, receivedAt, total, bidKey, hasBid, onGoing }) {
  const [now, setNow] = useState(() => Date.now());
  const said = useRef({});
  const lastTick = useRef(null);
  useEffect(() => {
    if (countdownMs == null) return undefined;
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, [countdownMs, receivedAt]);
  const ms = countdownMs == null ? null : Math.max(0, countdownMs - (now - receivedAt));
  useEffect(() => {
    if (ms == null || ms <= 0) return;
    if (ms < 3000) { const sec = Math.ceil(ms / 1000); if (lastTick.current !== sec) { lastTick.current = sec; sounds.tick(); } }
    if (!hasBid) return;
    const k = said.current[bidKey] || 0;
    if (ms < 2600 && k < 1) { said.current[bidKey] = 1; onGoing?.(1); }
    else if (ms < 1300 && k < 2) { said.current[bidKey] = 2; onGoing?.(2); }
  }, [ms, bidKey, hasBid, onGoing]);
  const pct = ms == null ? 0 : Math.min(1, ms / total);
  const r = 26; const c = 2 * Math.PI * r;
  const urgent = ms != null && ms < 3000;
  return (
    <div className="relative h-16 w-16" aria-label="Countdown">
      <svg viewBox="0 0 64 64" className="h-16 w-16 -rotate-90"><circle cx="32" cy="32" r={r} stroke="rgba(255,255,255,0.08)" strokeWidth="5" fill="none" />
        <circle cx="32" cy="32" r={r} stroke={urgent ? '#f87171' : '#e8c25a'} strokeWidth="5" fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} style={{ transition: 'stroke-dashoffset 0.2s linear' }} /></svg>
      <div className={`absolute inset-0 flex items-center justify-center text-lg font-bold tabular-nums ${urgent ? 'text-red-400' : 'text-white'}`}>{ms == null ? '–' : Math.ceil(ms / 1000)}</div>
    </div>
  );
});

/* ---------- Team tile (memoised: only re-renders when its own numbers change) ---------- */
const TeamTile = memo(function TeamTile({ t, leading, mine, squadSize, overseasLimit }) {
  const pct = (t.playerCount / squadSize) * 100;
  return (
    <div className={`relative overflow-hidden rounded-xl border p-2.5 transition-colors ${leading ? 'border-gold-400/70 bg-gold-400/10' : mine ? 'border-white/25 bg-white/[0.06]' : t.isHuman ? 'border-sky-400/25 bg-sky-400/[0.04]' : 'border-white/[0.06] bg-white/[0.02]'}`}>
      {t.activity === 'BID' && <div key={`${t.id}-${t.purse}-${leading}`} className="bid-flash absolute inset-0" style={{ background: t.primaryColor }} />}
      <div className="relative flex items-center gap-2.5">
        <TeamBadge team={t} size={34} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <span className="text-white">{t.shortName}</span>
            {mine ? <span className="rounded bg-gold-400 px-1 text-[9px] font-bold text-ink-950">YOU</span>
              : t.isHuman ? <span className="flex items-center gap-0.5 truncate rounded bg-sky-400/20 px-1 text-[9px] font-bold text-sky-200"><User size={9} />{t.username}</span>
                : <Bot size={11} className="text-slate-500" />}
            {leading && <Gavel size={11} className="text-gold-300" />}
            {t.activity === 'PASS' && !leading && <span className="text-[10px] font-normal text-slate-500">pass</span>}
          </div>
          <div className="text-sm font-bold tabular-nums text-slate-100">{formatCr(t.purse)}</div>
        </div>
        <div className="text-right text-[10px] leading-tight text-slate-400"><div><span className="font-semibold text-slate-200">{t.playerCount}</span>/{squadSize}</div><div className="flex items-center justify-end gap-0.5"><Plane size={9} />{t.overseasCount}/{overseasLimit}</div></div>
      </div>
      <div className="relative mt-2 h-1 overflow-hidden rounded-full bg-white/[0.06]"><div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: teamAccent(t) }} /></div>
    </div>
  );
}, (a, b) => a.leading === b.leading && a.mine === b.mine && a.squadSize === b.squadSize && a.t.purse === b.t.purse && a.t.playerCount === b.t.playerCount && a.t.overseasCount === b.t.overseasCount && a.t.activity === b.t.activity && a.t.username === b.t.username && a.t.isHuman === b.t.isHuman);

/* ---------- Player on the block (re-renders only when the player changes) ---------- */
const PlayerPanel = memo(function PlayerPanel({ p, lotNumber, emptyText }) {
  if (!p) {
    return (
      <div className="card flex min-h-[300px] flex-col items-center justify-center p-5 text-center text-slate-400">
        <Gavel size={36} className="mb-3 text-slate-600" />{emptyText}
      </div>
    );
  }
  return (
    <div className="card relative overflow-hidden p-5">
      <div key={p.id} className="fade-in">
        <div className="mb-4 flex items-center justify-between"><span className="chip border-gold-400/30 text-gold-300">{CATEGORY_LABEL[p.category]}</span><span className="text-xs text-slate-500">Lot #{lotNumber}</span></div>
        <div className="flex items-center gap-4">
          <PlayerAvatar player={p} size={88} />
          <div className="min-w-0">
            <Link to={`/players/${p.id}`} className="h-display block truncate text-3xl font-bold leading-tight text-white hover:text-gold-200">{p.fullName}</Link>
            <div className="mt-1 flex flex-wrap gap-1.5">
              <span className="chip">{p.country}</span><span className="chip">{ROLE_LABEL[p.role]}</span>
              {p.isOverseas && <span className="chip text-sky-300"><Plane size={10} /> Overseas</span>}
              {p.isUncapped && <span className="chip text-emerald-300">Uncapped</span>}
            </div>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg bg-white/[0.03] p-2"><div className="text-slate-500">Batting</div><div className="text-slate-200">{p.battingStyle} · {POSITION_LABEL[p.battingPosition]}</div></div>
          <div className="rounded-lg bg-white/[0.03] p-2"><div className="text-slate-500">Bowling</div><div className="text-slate-200">{p.bowlingStyle || 'Does not bowl'}</div></div>
        </div>
        <div className="mt-4 flex items-end justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
          <div><div className="text-[11px] uppercase tracking-wider text-slate-500">Base price</div><div className="text-2xl font-bold text-white">{formatCr(p.basePrice)}</div></div>
          <div className="text-right"><div className="text-[11px] uppercase tracking-wider text-slate-500" title="Editorial game rating – not a statistic">Game rating</div><div className={`text-3xl font-bold ${ratingColor(p.overallRating)}`}>{p.overallRating}</div></div>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-2 text-center text-xs">
          {[['BAT', p.battingRating], ['BOWL', p.bowlingRating], ['KEEP', p.keepingRating || '—'], ['FORM', p.formRating ?? 'N/A']].map(([k, v]) => <div key={k} className="rounded-lg bg-white/[0.03] py-1.5"><div className="text-[10px] text-slate-500">{k}</div><div className="font-semibold text-slate-200">{v}</div></div>)}
        </div>
        <div className="mt-2 rounded-lg bg-white/[0.03] px-2.5 py-1.5 text-[11px] text-slate-300"><span className="text-slate-500">Recent form · </span>{p.recentForm || 'Not available'}</div>
        <div className="mt-4"><PlayerStats player={p} compact /></div>
      </div>
    </div>
  );
}, (a, b) => a.p?.id === b.p?.id && a.p?.statsVerified === b.p?.statsVerified && a.emptyText === b.emptyText);

const BidHistory = memo(function BidHistory({ bids, teamsById, myTeamId }) {
  return (
    <div className="card p-4">
      <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Bid history</div>
      <div className="max-h-56 space-y-1.5 overflow-y-auto">
        {bids?.length ? bids.map((b, i) => { const t = teamsById.get(b.teamId); return (
          <div key={`${b.at}-${b.amount}`} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${i === 0 ? 'fade-in bg-white/[0.06]' : ''}`}>
            <TeamBadge team={t} size={22} /><span className="flex-1 text-slate-300">{t?.shortName}{!b.isAi && (t?.id === myTeamId ? ' (You)' : t?.username ? ` (${t.username})` : '')}</span><span className="font-semibold tabular-nums text-white">{formatCr(b.amount)}</span>
          </div>); }) : <div className="py-6 text-center text-xs text-slate-500">No bids on this lot yet.</div>}
      </div>
    </div>
  );
}, (a, b) => (a.bids?.length || 0) === (b.bids?.length || 0) && a.bids?.[0]?.at === b.bids?.[0]?.at && a.myTeamId === b.myTeamId);

const Commentary = memo(function Commentary({ items, lang, onLang }) {
  return (
    <div className="card p-4">
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" />{lang === 'hi' ? 'लाइव कमेंट्री' : 'Live commentary'}</div>
        <button onClick={() => onLang(lang === 'hi' ? 'en' : 'hi')} className="flex items-center gap-1 rounded-lg border border-white/10 px-2 py-0.5 text-[11px] font-semibold text-slate-300 hover:bg-white/5" title="Commentary language"><Languages size={12} />{lang === 'hi' ? 'हिंदी' : 'English'}</button>
      </div>
      <div className="max-h-56 space-y-2 overflow-y-auto">
        {items.map((c) => (
          <div key={c.id} className={`fade-in border-l-2 pl-2.5 leading-relaxed ${c.kind === 'sold' ? 'border-emerald-400 text-sm font-semibold text-emerald-100' : c.kind === 'lot' ? 'border-gold-400 text-xs text-slate-100' : c.kind === 'going' ? 'border-red-400 text-xs font-semibold text-red-200' : c.level >= 2 ? 'border-orange-400 text-xs font-medium text-orange-100' : 'border-white/10 text-xs text-slate-300'}`}>{c.text}</div>
        ))}
      </div>
    </div>
  );
}, (a, b) => a.items[0]?.id === b.items[0]?.id && a.lang === b.lang);

/* ---------- Multiplayer lobby (before the host starts) ---------- */
function Lobby({ s, isHost, myUserId }) {
  const [copied, setCopied] = useState(false);
  const link = `${window.location.origin}/join/${s.roomCode}`;
  const copy = async () => { try { await navigator.clipboard.writeText(`IPL Auction room code: ${s.roomCode}\n${link}`); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard blocked */ } };
  return (
    <div className="card mb-4 flex flex-col gap-4 border-sky-400/25 p-5 md:flex-row md:items-center">
      <div className="flex items-center gap-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-sky-400/15 text-sky-300"><Users size={22} /></div>
        <div>
          <div className="text-xs uppercase tracking-wider text-slate-400">Multiplayer room code</div>
          <div className="flex items-center gap-2"><span className="h-display text-3xl font-bold tracking-[0.2em] text-white">{s.roomCode}</span>
            <button onClick={copy} className="btn-ghost px-2.5 py-1.5 text-xs">{copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy invite'}</button></div>
          <div className="mt-0.5 text-xs text-slate-500">Friends: Dashboard → <b>Join room</b> → enter this code, or open {link}</div>
        </div>
      </div>
      <div className="flex flex-1 flex-wrap gap-2 md:justify-end">
        {s.participants.map((p) => (
          <span key={p.teamId} className={`chip py-1 ${p.userId === myUserId ? 'border-gold-400/40 text-gold-200' : 'text-sky-200'}`}><User size={11} />{p.username} · {p.shortName}{p.isHost && ' · host'}</span>
        ))}
        <span className="chip py-1 text-slate-400"><Bot size={11} />{10 - s.participants.length} AI</span>
      </div>
      {!isHost && <div className="text-sm text-amber-200 md:w-56 md:text-right">Waiting for the host to start the auction…</div>}
    </div>
  );
}

export default function LiveAuction() {
  const { id } = useParams();
  useAuctionSocket(id);
  const dispatch = useDispatch();
  const s = useSelector((st) => st.auction.live);
  const connected = useSelector((st) => st.auction.connected);
  const lastEvent = useSelector((st) => st.auction.lastEvent);
  const receivedAt = useSelector((st) => st.auction.receivedAt);
  const me = useSelector((st) => st.auth.user);
  const [muted, setMute] = useState(isMuted());
  const [voiceOn, setVoice] = useState(isVoiceOn());
  const [lang, setLang] = useState(getLanguage());
  const [feed, setFeed] = useState(() => [{ id: 'welcome', kind: 'info', level: 0, text: welcomeLine(getLanguage()) }]);
  const commentator = useRef(createCommentator());
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState(null);
  const [custom, setCustom] = useState('');
  const [confirmSim, setConfirmSim] = useState(false);

  const teamsById = useMemo(() => new Map((s?.teams || []).map((t) => [t.id, t])), [s?.teams]);

  // Real-time commentary: every server event becomes a line in the feed and (optionally) speech.
  const commentate = useCallback((e) => {
    const l = commentator.current.line(e, { lang, myUserId: me?.id });
    if (!l) return;
    setFeed((f) => [{ ...l, id: `${Date.now()}-${Math.random()}` }, ...f].slice(0, 40));
    say({ ...l, lang });
  }, [lang, me?.id]);
  useEffect(() => {
    if (!lastEvent) return;
    const e = lastEvent;
    if (e.type === 'BID') (me && e.userId === me.id ? sounds.myBid : sounds.bid)();
    if (e.type === 'LOT') sounds.lot();
    if (e.type === 'SOLD') sounds.sold();
    if (e.type === 'UNSOLD') sounds.unsold();
    commentate(e);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastEvent]);
  const onGoing = useCallback((step) => commentate({ type: 'GOING', step }), [commentate]);
  const changeLang = useCallback((l) => { setLanguage(l); setLang(l); setFeed((f) => [{ id: `lang-${Date.now()}`, kind: 'info', level: 0, text: welcomeLine(l) }, ...f]); }, []);
  useEffect(() => { if (err) { const t = setTimeout(() => setErr(null), 4000); return () => clearTimeout(t); } return undefined; }, [err]);
  useEffect(() => () => stopSpeaking(), []);

  const act = useCallback(async (action, body) => {
    setBusy(action); setErr(null);
    try { const r = await api.post(`/auctions/${id}/actions/${action}`, body || {}); if (r.data?.state) dispatch(setLive(r.data.state)); } catch (e) { setErr(errMsg(e)); } finally { setBusy(null); }
  }, [id, dispatch]);

  if (!s) return <Loading label="Connecting to the auction room…" />;

  const bid = (amount) => act('bid', amount ? { amount } : {});
  const lot = s.lot; const p = lot?.player;
  const myTeamId = s.participants?.find((x) => x.userId === me?.id)?.teamId ?? null;
  const human = myTeamId != null ? s.humans?.[myTeamId] : null;
  const isHost = s.hostUserId === me?.id;
  const autopilotOn = !!human?.autopilot;
  const leader = lot?.currentBidderId ? teamsById.get(lot.currentBidderId) : null;
  const humanTeam = teamsById.get(myTeamId);
  const step = (amt) => { const tiers = s.config.bidIncrements; for (const t of tiers) if (t.upTo == null || amt < t.upTo) return t.step; return tiers[tiers.length - 1].step; };
  const jumps = human?.nextBid ? [step(human.nextBid) * 2, step(human.nextBid) * 4, step(human.nextBid) * 8].map((j) => human.nextBid + j) : [];
  const running = s.status === 'RUNNING';
  const done = s.status === 'COMPLETED';
  const filled = s.teams.reduce((a, t) => a + t.playerCount, 0);
  const emptyText = done ? 'No more players.' : s.status === 'READY' ? 'Press "Start auction" to bring the first player to the block.' : 'Waiting for the next player…';
  const toggleVoice = () => { const v = !voiceOn; setVoiceOn(v); setVoice(v); if (v) say({ kind: 'sold', level: 0, lang, speech: lang === 'hi' ? 'आवाज़ वाली कमेंट्री चालू।' : 'Voice commentary on.' }); };
  const missingHindiVoice = voiceOn && lang === 'hi' && voiceSupported() && !voiceName('hi');

  return (
    <div className="-mt-2">
      {/* ---------- TOP BAR ---------- */}
      <div className="card mb-4 flex flex-wrap items-center gap-4 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${running ? 'bg-red-500/15 text-red-300' : 'bg-white/5 text-slate-400'}`}>
            <Radio size={12} className={running ? 'animate-pulse' : ''} />{running ? 'Live' : s.status === 'PAUSED' ? 'Paused' : done ? 'Completed' : 'Ready'}
          </div>
          <div className="h-display text-xl font-bold text-white">IPL Auction</div>
        </div>
        <div className="flex gap-5 text-xs text-slate-400">
          <div><div className="uppercase tracking-wider">Round</div><div className="text-sm font-semibold text-white">{s.round === 1 ? 'Main' : `Accelerated ${s.round}`}</div></div>
          <div><div className="uppercase tracking-wider">Lot</div><div className="text-sm font-semibold text-white">{lot ? `${lot.lotNumber} / ${s.totalLots}` : '—'}</div></div>
          <div><div className="uppercase tracking-wider">Slots filled</div><div className="text-sm font-semibold text-white">{filled} / {s.config.squadSize * 10}</div></div>
          <div className="hidden sm:block"><div className="uppercase tracking-wider">Sold · Unsold</div><div className="text-sm font-semibold text-white">{s.progress.sold} · {s.progress.unsold}</div></div>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <span title={connected ? 'Connected' : 'Reconnecting…'}>{connected ? <Wifi size={16} className="text-emerald-400" /> : <WifiOff size={16} className="text-red-400" />}</span>
          {!done && isHost && (running
            ? <button className="btn-ghost px-3 py-2" onClick={() => act('pause')} disabled={!!busy}><Pause size={15} /> Pause</button>
            : <button className="btn-primary px-3 py-2" onClick={() => act('start')} disabled={!!busy}><Play size={15} /> {s.status === 'READY' ? 'Start auction' : 'Resume'}</button>)}
          {!done && !isHost && !running && <span className="text-xs text-amber-200">{s.status === 'READY' ? 'Waiting for host…' : 'Paused by host'}</span>}
          {!done && isHost && <button className={`btn-ghost px-3 py-2 ${s.speed === 'FAST' ? 'text-gold-300' : ''}`} onClick={() => act('speed', { speed: s.speed === 'FAST' ? 'NORMAL' : 'FAST' })} title="Toggle pace"><Gauge size={15} /> {s.speed === 'FAST' ? 'Fast' : 'Normal'}</button>}
          {!done && human && <button className={`btn-ghost px-3 py-2 ${autopilotOn ? 'border-gold-400/50 text-gold-300' : ''}`} onClick={() => act('autopilot', { enabled: !autopilotOn })} title="Let an AI manager bid for your team"><Bot size={15} /> Autopilot {autopilotOn ? 'on' : 'off'}</button>}
          {!done && isHost && <button className="btn-ghost px-3 py-2" onClick={() => setConfirmSim(true)} title="Finish instantly"><FastForward size={15} /> Simulate to end</button>}
          {voiceSupported() && <button className={`btn-ghost px-3 py-2 ${voiceOn ? 'text-gold-300' : ''}`} onClick={toggleVoice} title="Voice commentary"><span className="sr-only">Voice commentary</span>{voiceOn ? <Mic size={15} /> : <MicOff size={15} />} Voice</button>}
          <button className="btn-ghost px-3 py-2" onClick={() => { setMuted(!muted); setMute(!muted); }} aria-label="Mute sound effects" title="Sound effects">{muted ? <VolumeX size={15} /> : <Volume2 size={15} />}</button>
          <Countdown countdownMs={lot?.countdownMs ?? null} receivedAt={receivedAt || Date.now()} total={lot?.countdownTotalMs || 8000} bidKey={`${lot?.lotNumber}-${lot?.currentBid}`} hasBid={!!lot?.currentBidderId} onGoing={onGoing} />
        </div>
      </div>

      {s.isMultiplayer && s.status === 'READY' && <Lobby s={s} isHost={isHost} myUserId={me?.id} />}
      {s.isMultiplayer && s.status !== 'READY' && !done && <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-slate-400"><Users size={13} className="text-sky-300" /> Room <b className="tracking-widest text-slate-200">{s.roomCode}</b> ·{s.participants.map((x) => <span key={x.teamId} className="chip">{x.username} · {x.shortName}</span>)}</div>}
      {missingHindiVoice && <div className="mb-3 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">Hindi voice is not installed in this browser, so Hindi commentary is text-only. Use Microsoft Edge or Chrome (they include “Swara” / “Google हिन्दी” voices), or switch commentary to English.</div>}
      {done && (
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="card mb-4 flex flex-col items-center gap-3 border-gold-400/30 bg-gold-400/5 p-6 text-center sm:flex-row sm:text-left">
          <Trophy className="text-gold-300" size={36} />
          <div className="flex-1"><div className="h-display text-2xl font-bold text-white">The auction is complete</div><div className="text-sm text-slate-400">All squads are finalised. Rankings and best XIs have been calculated.</div></div>
          <Link to={`/auction/${id}/results`} className="btn-primary">View results</Link>
        </motion.div>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_340px]">
        <PlayerPanel p={p} lotNumber={lot?.lotNumber} emptyText={emptyText} />

        {/* ---------- CENTER: BIDDING ---------- */}
        <div className="flex flex-col gap-4">
          <div className="card relative flex min-h-[290px] flex-col items-center justify-center overflow-hidden p-6 text-center">
            {leader && <div className="pointer-events-none absolute inset-0 opacity-20" style={{ background: `radial-gradient(500px 220px at 50% 30%, ${leader.primaryColor}, transparent 70%)` }} />}
            <div className="relative text-xs font-semibold uppercase tracking-[0.25em] text-slate-400">{lot?.currentBid ? 'Current bid' : lot ? 'Opening at base price' : 'Current bid'}</div>
            <div key={lot?.currentBid ?? 'none'} className="bid-pop h-display relative mt-2 text-6xl font-bold tabular-nums text-white sm:text-7xl">{lot ? formatCr(lot.currentBid ?? lot.basePrice) : '—'}</div>
            <div className="relative mt-4 flex min-h-[44px] items-center gap-3">
              {leader ? (<><TeamBadge team={leader} size={40} /><div className="text-left"><div className="text-[11px] uppercase tracking-wider text-slate-500">Highest bidder</div><div className="font-semibold text-white">{leader.name}{leader.id === myTeamId ? ' (You)' : leader.username ? ` (${leader.username})` : ''}</div></div></>)
                : <div className="text-sm text-slate-500">{lot ? 'No bids yet' : ''}</div>}
            </div>
            {lot && <div className="relative mt-3 text-xs text-slate-500">Next valid bid: <span className="font-semibold text-slate-300">{formatCr(lot.nextBid)}</span></div>}
            <AnimatePresence>
              {s.phase === 'RESULT' && s.lastResult && (
                <motion.div key={s.lastResult.playerId} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 flex flex-col items-center justify-center bg-ink-950/90">
                  <motion.div initial={{ scale: 2.2, rotate: -12, opacity: 0 }} animate={{ scale: 1, rotate: -6, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 16 }}
                    className={`h-display rounded-xl border-4 px-8 py-2 text-6xl font-bold ${s.lastResult.type === 'SOLD' ? 'border-emerald-400 text-emerald-300' : 'border-slate-500 text-slate-400'}`}>
                    {s.lastResult.type}
                  </motion.div>
                  <div className="mt-5 text-lg font-semibold text-white">{s.lastResult.playerName}</div>
                  {s.lastResult.type === 'SOLD' && <div className="mt-1 text-sm text-slate-300">to <span className="font-semibold">{s.lastResult.teamName}</span> for <span className="font-bold text-gold-300">{formatCr(s.lastResult.price)}</span></div>}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* ---------- USER BID CONTROLS ---------- */}
          <div className="card p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">{humanTeam && <TeamBadge team={humanTeam} size={26} />}<span className="text-slate-400">Your purse</span><span className="font-bold text-white">{formatCr(humanTeam?.purse)}</span></div>
              <div className="text-slate-400">Max bid now <span className="font-semibold text-gold-300">{formatCr(human?.maxBid)}</span> · {humanTeam?.playerCount}/{s.config.squadSize} players</div>
            </div>
            {!human ? (
              <div className="rounded-xl border border-white/10 p-3 text-center text-sm text-slate-400">You are watching this auction.</div>
            ) : autopilotOn ? (
              <div className="rounded-xl border border-gold-400/30 bg-gold-400/10 p-3 text-center text-sm text-gold-200"><Bot size={15} className="mr-1 inline" /> Autopilot is bidding for you. Turn it off to bid manually.</div>
            ) : (
              <>
                <button onClick={() => bid()} disabled={!human?.canBid || !!busy} className="btn-primary w-full py-4 text-lg">
                  {busy === 'bid' ? <Spinner /> : <Zap size={20} />} BID {human?.nextBid ? formatCr(human.nextBid) : ''}
                </button>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {jumps.map((amt) => <button key={amt} onClick={() => bid(amt)} disabled={!human?.canBid || amt > (human?.maxBid ?? 0) || !!busy} className="btn-ghost py-2 text-xs">Jump to {formatCr(amt)}</button>)}
                </div>
                <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); const v = Math.round(Number(custom) * 100); if (v) bid(v); setCustom(''); }}>
                  <input className="input py-2" type="number" step="0.05" min="0" placeholder="Custom bid in ₹ Cr (e.g. 4.5)" value={custom} onChange={(e) => setCustom(e.target.value)} disabled={!human?.canBid} />
                  <button className="btn-ghost shrink-0" disabled={!human?.canBid || !custom}>Bid</button>
                </form>
                {human?.blockReason && !done && <div className="mt-2 text-center text-xs text-slate-400">{human.blockReason}</div>}
                {!running && !done && <div className="mt-2 text-center text-xs text-amber-300/80">Auction is {s.status === 'READY' ? (isHost ? 'not started' : 'waiting for the host') : 'paused'}.</div>}
              </>
            )}
            {err && <div className="mt-2 rounded-lg bg-red-500/10 px-3 py-2 text-center text-xs text-red-300">{err}</div>}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <BidHistory bids={lot?.bids} teamsById={teamsById} myTeamId={myTeamId} />
            <Commentary items={feed} lang={lang} onLang={changeLang} />
          </div>
        </div>

        {/* ---------- RIGHT: TEAMS ---------- */}
        <div className="card p-3">
          <div className="mb-2 flex items-center justify-between px-1 text-xs font-semibold uppercase tracking-wider text-slate-400"><span>Franchises</span><span className="font-normal normal-case">Purse · squad · overseas</span></div>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
            {[...s.teams].sort((a, b) => ((b.id === myTeamId) - (a.id === myTeamId)) || (b.isHuman - a.isHuman) || a.id - b.id).map((t) => <TeamTile key={t.id} t={t} mine={t.id === myTeamId} leading={lot?.currentBidderId === t.id} squadSize={s.config.squadSize} overseasLimit={s.config.overseasLimit} />)}
          </div>
        </div>
      </div>

      <Modal open={confirmSim} onClose={() => setConfirmSim(false)} title="Simulate the rest of the auction?">
        <p className="text-sm text-slate-400">AI managers will take over every franchise{s.isMultiplayer ? ' (including your friends\')' : ' (including yours)'} and every remaining lot will be auctioned instantly. You cannot undo this.</p>
        <div className="mt-5 flex justify-end gap-2">
          <button className="btn-ghost" onClick={() => setConfirmSim(false)}>Cancel</button>
          <button className="btn-primary" disabled={busy === 'simulate'} onClick={async () => { await act('simulate'); setConfirmSim(false); }}>{busy === 'simulate' ? <Spinner /> : <FastForward size={16} />} Simulate</button>
        </div>
      </Modal>
    </div>
  );
}
