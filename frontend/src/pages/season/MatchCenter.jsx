import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { ArrowLeft, Play, SkipForward, FastForward, Zap, Volume2, VolumeX, CloudRain, Sun, Cloud, Droplets, Shield, Swords, Rocket, Minus, Target, Coins } from 'lucide-react';
import { api, errMsg } from '../../services/api.js';
import { useSeasonSocket } from '../../hooks/useSeasonSocket.js';
import { Card, Loading, ErrorState, Spinner, Modal } from '../../components/ui.jsx';
import TeamBadge from '../../components/TeamBadge.jsx';
import Field2D from '../../components/season/Field2D.jsx';
import Scorecard, { namesOf } from '../../components/season/Scorecard.jsx';
import { matchLine, ballLabel, matchWelcome } from '../../utils/matchCommentator.js';
import { say, isVoiceOn, setVoiceOn, voiceSupported, getLanguage, setLanguage, stopSpeaking } from '../../utils/voice.js';
import { teamAccent } from '../../utils/format.js';

const overs = (balls) => `${Math.floor(balls / 6)}${balls % 6 ? `.${balls % 6}` : ''}`;
const WEATHER_ICON = { SUNNY: Sun, OVERCAST: Cloud, DEW: Droplets, RAIN: CloudRain };
const BAT_MODES = [['DEFEND', 'Defend', Shield, 'Safe – fewer boundaries, far fewer wickets'], ['NORMAL', 'Normal', Minus, 'Balanced'], ['ATTACK', 'Attack', Swords, 'More fours and sixes, more risk'], ['LOFT', 'Loft', Rocket, 'All-out sixes – highest risk']];
const BOWL_MODES = [['DEFEND', 'Defend', Shield, 'Tight lines, fewer boundaries'], ['NORMAL', 'Normal', Minus, 'Balanced'], ['ATTACK', 'Attack', Target, 'Hunt wickets, may leak runs']];
const SPEEDS = { slow: 1.4, normal: 0.9, fast: 0.45 };

export default function MatchCenter() {
  const { id, fid } = useParams();
  const me = useSelector((s) => s.auth.user);
  const [data, setData] = useState(null); const [error, setError] = useState(null);
  const [view, setView] = useState(null); const [myKeys, setMyKeys] = useState([]);
  const [feed, setFeed] = useState([]); const [ev, setEv] = useState(null); const [shown, setShown] = useState(null);
  const [busy, setBusy] = useState(null); const [msg, setMsg] = useState(null);
  const [tab, setTab] = useState('live'); const [ballOnly, setBallOnly] = useState(false);
  const [voice, setVoice] = useState(isVoiceOn()); const [lang, setLang] = useState(getLanguage());
  const [speed, setSpeed] = useState(() => { try { return localStorage.getItem('ipl_match_speed') || 'normal'; } catch { return 'normal'; } });
  const queue = useRef([]); const timer = useRef(null); const running = useRef(false); const pendingView = useRef(null); const lineN = useRef(0);
  const viewRef = useRef(null); viewRef.current = view;
  const langRef = useRef(lang); langRef.current = lang;
  const speedRef = useRef(speed); speedRef.current = speed;

  const load = useCallback(async () => {
    try {
      const r = await api.get(`/seasons/${id}/fixtures/${fid}`);
      setData(r.data); setError(null);
      const v = r.data.view || r.data.summary?.view;
      setView(v); setMyKeys(r.data.myKeys || []); setShown(null);
      const recent = r.data.recent || [];
      if (v) { const names = namesOf(v); setFeed(recent.slice().reverse().map((e) => ({ ...matchLine(e, names, v.teams, langRef.current, lineN.current++), n: e.n }))); }
    } catch (e) { setError(errMsg(e)); }
  }, [id, fid]);
  useEffect(() => { load(); return () => { clearTimeout(timer.current); stopSpeaking(); }; }, [load]);

  // ---- ball animation queue ----
  const pump = useCallback(() => {
    clearTimeout(timer.current);
    const next = queue.current.shift();
    if (!next) {
      running.current = false; setShown(null);
      if (pendingView.current) { setView(pendingView.current); pendingView.current = null; }
      return;
    }
    const v = viewRef.current || pendingView.current;
    const names = namesOf(pendingView.current || v);
    const line = { ...matchLine(next, names, (pendingView.current || v)?.teams, langRef.current, lineN.current++), n: next.n };
    setEv(next); setShown(next);
    setFeed((f) => [line, ...f].slice(0, 160));
    if (isVoiceOn()) say({ ...line, lang: langRef.current });
    const dur = SPEEDS[speedRef.current] || 0.9;
    const pause = next.o === 'W' || next.r === 6 || next.milestone || next.inningsEnd ? 1.9 : next.r === 4 ? 1.5 : 1.1;
    timer.current = setTimeout(pump, (dur + pause * dur) * 1000);
  }, []);
  const skip = () => {
    const v = pendingView.current || viewRef.current; const names = namesOf(v);
    const lines = queue.current.map((e) => ({ ...matchLine(e, names, v?.teams, langRef.current, lineN.current++), n: e.n })).reverse();
    queue.current = []; clearTimeout(timer.current); running.current = false; stopSpeaking();
    setFeed((f) => [...lines, ...f].slice(0, 160)); setShown(null);
    if (pendingView.current) { setView(pendingView.current); pendingView.current = null; }
  };
  const animating = shown != null;

  const receive = useCallback((events, newView, { animate = true } = {}) => {
    if (!events?.length) { setView(newView); return; }
    if (!animate || events.length > 8) {
      // Bulk simulation: show the highlights in the feed, jump to the new state
      const names = namesOf(newView);
      const key = events.filter((e) => e.o === 'W' || e.r === 6 || e.milestone || e.inningsEnd || e.matchEnd);
      const lines = key.slice(-25).map((e) => ({ ...matchLine(e, names, newView.teams, langRef.current, lineN.current++), n: e.n })).reverse();
      setFeed((f) => [...lines, ...f].slice(0, 160));
      setEv(events[events.length - 1]); setView(newView); setShown(null);
      const last = lines[0]; if (last && isVoiceOn()) say({ ...last, lang: langRef.current });
      return;
    }
    pendingView.current = newView;
    queue.current.push(...events);
    if (!running.current) { running.current = true; pump(); }
  }, [pump]);

  useSeasonSocket(id, {
    onMatch: (p) => {
      if (Number(p.fixtureId) !== Number(fid) || p.by === me?.id) return;
      if (!viewRef.current && !pendingView.current) { load(); return; }
      receive(p.events, p.view);
    },
  });

  const act = async (type, extra = {}) => {
    setBusy(type); setMsg(null);
    try {
      const r = await api.post(`/seasons/${id}/fixtures/${fid}/action`, { type, ...extra });
      setMyKeys(r.data.myKeys || myKeys);
      receive(r.data.events, r.data.view, { animate: type === 'BALL' || type === 'OVER' });
      if (r.data.done) setTimeout(load, 300);
    } catch (e) { setMsg(errMsg(e)); } finally { setBusy(null); }
  };
  const start = async () => {
    setBusy('start'); setMsg(null);
    try {
      const r = await api.post(`/seasons/${id}/fixtures/${fid}/start`);
      setView(r.data.view); setMyKeys(r.data.myKeys || []); setData((d) => ({ ...d, preview: false, fixture: r.data.fixture }));
      const v = r.data.view; const pitch = v.pitchLabel;
      const w = matchWelcome(langRef.current, v.teams.A.name, v.teams.B.name, pitch);
      setFeed([{ text: w, n: 0, over: '', label: '' }]); if (isVoiceOn()) say({ speech: w, kind: 'lot', lang: langRef.current });
    } catch (e) { setMsg(errMsg(e)); } finally { setBusy(null); }
  };
  const quickSim = async () => {
    setBusy('quick'); setMsg(null);
    try { await api.post(`/seasons/${id}/fixtures/${fid}/sim`); await load(); } catch (e) { setMsg(errMsg(e)); } finally { setBusy(null); }
  };

  const names = useMemo(() => namesOf(view), [view]);
  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!data || !view) return <Loading label="Loading match…" />;

  const A = view.teams.A; const B = view.teams.B;
  const done = view.status === 'DONE' || data.done;
  const inn = view.current >= 0 ? view.innings[view.current] : null;
  const live = view.live;
  const batting = inn && myKeys.includes(inn.batKey); const bowling = inn && myKeys.includes(inn.bowlKey);
  const tossPending = view.toss && !view.toss.decision;
  const iWonToss = tossPending && myKeys.includes(view.toss.winner);
  const h2h = A.human && B.human;
  const WIcon = WEATHER_ICON[view.weather] || Sun;
  // Score shown: during an animation follow the ball being animated
  const score = shown?.s && inn && shown.inn === view.current ? shown.s : inn ? { runs: inn.runs, wkts: inn.wkts, legal: inn.legal, target: inn.target } : null;
  const recentBalls = (() => {
    const evs = [];
    for (const l of feed) { if (!l.label) continue; evs.push(l); if (evs.length >= 10) break; }
    return evs.reverse();
  })();
  const sumBowler = (bid) => inn?.bowlers.find((b) => b.id === bid);
  const bat = (bid) => inn?.batters.find((b) => b.id === bid);

  return (
    <div>
      <Link to={`/season/${id}`} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white"><ArrowLeft size={14} /> Season hub</Link>

      {/* Scoreboard */}
      <Card className="mb-4 overflow-hidden">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 p-4">
          <div className="text-xs uppercase tracking-widest text-gold-300">{data.fixture?.stageLabel} · Match {data.fixture?.matchNo}</div>
          <div className="flex items-center gap-2 text-xs text-slate-400"><span className="chip">{view.pitchLabel}</span><span className="chip"><WIcon size={12} /> {view.weatherLabel}</span>{view.oversPerSide < 20 && <span className="chip border-sky-400/40 text-sky-300">Reduced to {view.oversPerSide} overs</span>}</div>
          {view.toss?.decision && <div className="text-xs text-slate-400">{view.teams[view.toss.winner].shortName} won the toss and chose to {view.toss.decision === 'BAT' ? 'bat' : 'bowl'}</div>}
        </div>
        <div className="grid gap-3 px-4 pb-4 sm:grid-cols-2">
          {['A', 'B'].map((k) => {
            const t = view.teams[k]; const is = view.innings.filter((i) => i.batKey === k);
            const battingNow = inn && inn.batKey === k && !done;
            return (
              <div key={k} className={`flex items-center gap-3 rounded-xl border p-3 ${battingNow ? 'border-gold-400/40 bg-gold-400/[0.06]' : 'border-white/[0.06]'}`}>
                <TeamBadge team={t} size={44} />
                <div className="flex-1"><div className="font-semibold text-white">{t.name}</div><div className="text-[11px] text-slate-500">{t.human ? (myKeys.includes(k) ? 'You' : 'Human manager') : 'AI manager'}{view.homeKey === k ? ' · home' : ''}</div></div>
                <div className="text-right">
                  {is.map((i, j) => (
                    <div key={j} className={i.isSuper ? 'text-xs text-slate-400' : 'h-display text-2xl font-bold tabular-nums text-white'}>
                      {i === inn && score && !done ? `${score.runs}/${score.wkts}` : `${i.runs}/${i.wkts}`}
                      <span className="ml-1 text-xs font-normal text-slate-400">({i === inn && score && !done ? overs(score.legal) : overs(i.legal)}){i.isSuper ? ' SO' : ''}</span>
                    </div>
                  ))}
                  {!is.length && <div className="text-sm text-slate-500">Yet to bat</div>}
                </div>
              </div>
            );
          })}
        </div>
        {!done && inn && live && (
          <div className="flex flex-wrap gap-x-5 gap-y-1 border-t border-white/[0.06] px-4 py-2 text-xs text-slate-400">
            <span>CRR <b className="text-slate-200">{live.crr.toFixed(2)}</b></span>
            {live.need != null && <span>Need <b className="text-gold-300">{Math.max(0, (score?.target ?? inn.target) - (score?.runs ?? inn.runs))}</b> off <b className="text-gold-300">{inn.overs * 6 - (score?.legal ?? inn.legal)}</b> · RRR <b className="text-slate-200">{live.rrr?.toFixed(2)}</b></span>}
            <span>Partnership <b className="text-slate-200">{live.partnership.runs} ({live.partnership.balls})</b></span>
            {live.freeHit && <span className="font-semibold text-amber-300">FREE HIT</span>}
            {inn.isSuper && <span className="font-semibold text-gold-300">SUPER OVER</span>}
          </div>
        )}
        {done && view.result && <div className="border-t border-white/[0.06] bg-gold-400/[0.08] px-4 py-3 text-center font-semibold text-gold-200">{view.result.text}{data.summary?.potm && <span className="ml-3 text-sm font-normal text-slate-300">Player of the match: <b className="text-white">{data.summary.potm.name}</b> ({data.summary.potm.points} pts)</span>}</div>}
      </Card>

      {msg && <div className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">{msg}</div>}

      {/* Pre-match */}
      {data.preview && (
        <Card className="mb-4 p-5">
          <div className="grid gap-4 md:grid-cols-2">
            {['A', 'B'].map((k) => (
              <div key={k}><div className="mb-2 font-semibold text-white">{view.teams[k].name} – playing XI</div>
                <ol className="space-y-0.5 text-sm text-slate-300">{view.teams[k].xi.map((p, i) => <li key={p.id}>{i + 1}. {p.name} <span className="text-xs text-slate-500">{p.role?.replace('_', '-').toLowerCase()}</span></li>)}</ol></div>
            ))}
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            {data.isNext ? <>
              <button className="btn-primary" disabled={!!busy} onClick={start}>{busy === 'start' ? <Spinner /> : <Play size={16} />} Start match (toss)</button>
              <button className="btn-ghost" disabled={!!busy} onClick={quickSim}>{busy === 'quick' ? <Spinner /> : <Zap size={16} />} Quick sim (instant result)</button>
              <Link to={`/season/${id}/squad`} className="btn-ghost">Change XI</Link>
            </> : <div className="text-sm text-slate-400">This fixture is not next in the schedule yet.</div>}
          </div>
        </Card>
      )}

      {!data.preview && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="space-y-4">
            <div className="flex gap-1">{[['live', 'Live'], ['card', 'Scorecard']].map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${tab === k ? 'bg-gold-400/15 text-gold-300' : 'text-slate-400'}`}>{l}</button>)}</div>
            {tab === 'card' ? <Card><Scorecard view={view} /></Card> : (
              <Card className="p-3">
                <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_220px]">
                  <div className="mx-auto aspect-square w-full max-w-[460px]">
                    <Field2D event={ev} duration={SPEEDS[speed]} batColor={inn ? teamAccent(view.teams[inn.batKey]) : undefined} bowlColor={inn ? teamAccent(view.teams[inn.bowlKey]) : undefined} />
                  </div>
                  <div className="space-y-3 text-sm">
                    {inn && !done && live && <>
                      <div className="rounded-lg bg-white/[0.03] p-2.5">
                        <div className="mb-1 text-[11px] uppercase tracking-wider text-slate-500">Batting</div>
                        {[live.striker, live.nonStriker].map((bid) => { const b = bat(bid); return b && <div key={bid} className="flex justify-between"><span className={bid === live.striker ? 'font-semibold text-white' : 'text-slate-300'}>{b.name}{bid === live.striker ? ' *' : ''}</span><span className="tabular-nums">{b.runs} ({b.balls})</span></div>; })}
                      </div>
                      <div className="rounded-lg bg-white/[0.03] p-2.5">
                        <div className="mb-1 text-[11px] uppercase tracking-wider text-slate-500">Bowling</div>
                        {(() => { const bid = live.bowler ?? live.lastBowler; const b = sumBowler(bid); return b ? <div className="flex justify-between"><span className="text-slate-200">{b.name}</span><span className="tabular-nums">{b.wkts}-{b.runs} ({overs(b.legal)})</span></div> : <div className="text-slate-500">New over</div>; })()}
                      </div>
                      <div className="rounded-lg bg-white/[0.03] p-2.5 text-xs">
                        <div className="mb-1 text-[11px] uppercase tracking-wider text-slate-500">Plans</div>
                        <div>Batting: <b className="text-slate-200">{live.ballMode || live.batMode}</b>{live.aiBatMode ? ' (AI)' : ''}</div>
                        <div>Bowling: <b className="text-slate-200">{live.bowlMode}</b>{live.aiBowlMode ? ' (AI)' : ''}</div>
                      </div>
                    </>}
                    <div className="flex flex-wrap gap-1">{recentBalls.map((l, i) => <span key={i} className={`flex h-7 min-w-[28px] items-center justify-center rounded-md px-1 text-xs font-bold ${l.isWicket ? 'bg-red-500/80 text-white' : l.label === '6' ? 'bg-gold-400 text-ink-950' : l.label === '4' ? 'bg-emerald-500/80 text-white' : 'bg-white/[0.06] text-slate-300'}`}>{l.label}</span>)}</div>
                  </div>
                </div>
              </Card>
            )}

            {/* Controls */}
            {!done && !tossPending && (
              <Card className="p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <button className="btn-primary" disabled={!!busy || animating} onClick={() => act('BALL')}>{busy === 'BALL' ? <Spinner /> : <Play size={16} />} Next ball</button>
                  <button className="btn-ghost" disabled={!!busy || animating} onClick={() => act('OVER')}>{busy === 'OVER' ? <Spinner /> : <SkipForward size={16} />} Play over</button>
                  <button className="btn-ghost" disabled={!!busy || animating || (h2h && !data.isHost)} onClick={() => act('INNINGS')} title="AI captain decides for both sides">{busy === 'INNINGS' ? <Spinner /> : <FastForward size={16} />} Sim innings</button>
                  <button className="btn-ghost" disabled={!!busy || animating || (h2h && !data.isHost)} onClick={() => act('MATCH')}>{busy === 'MATCH' ? <Spinner /> : <Zap size={16} />} Sim match</button>
                  {animating && <button className="btn-ghost" onClick={skip}>Skip animation</button>}
                  <div className="ml-auto flex items-center gap-1 text-xs text-slate-400">Speed {Object.keys(SPEEDS).map((s) => <button key={s} onClick={() => { setSpeed(s); try { localStorage.setItem('ipl_match_speed', s); } catch { /* ignore */ } }} className={`chip ${speed === s ? 'border-gold-400/50 text-gold-300' : ''}`}>{s}</button>)}</div>
                </div>
                {inn && live?.overStart && view.teams[inn.bowlKey].human && !bowling && <div className="mt-2 text-xs text-amber-300">Waiting for {view.teams[inn.bowlKey].shortName} to choose the bowler for the next over…</div>}
              </Card>
            )}

            {/* Decisions */}
            {!done && inn && live && batting && (
              <Card className="p-4">
                <div className="mb-2 flex items-center justify-between"><div className="font-semibold text-white">Batting approach</div>
                  <label className="flex items-center gap-1.5 text-xs text-slate-400"><input type="checkbox" checked={ballOnly} onChange={(e) => setBallOnly(e.target.checked)} /> next ball only</label></div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {BAT_MODES.map(([k, l, I, d]) => {
                    const active = (live.ballMode || live.batMode) === k;
                    return <button key={k} disabled={!!busy} onClick={() => act('BAT_MODE', { mode: k, scope: ballOnly ? 'ball' : 'over' })} className={`rounded-xl border p-2.5 text-left transition ${active ? 'border-gold-400/60 bg-gold-400/10' : 'border-white/10 hover:border-white/20'}`}><div className="flex items-center gap-1.5 font-semibold text-white"><I size={15} />{l}</div><div className="mt-0.5 text-[11px] text-slate-400">{d}</div></button>;
                  })}
                </div>
                {live.aiBowlMode && <div className="mt-2 text-xs text-slate-400">Opposition bowling plan this over: <b className="text-slate-200">{live.aiBowlMode}</b></div>}
              </Card>
            )}
            {!done && inn && live && bowling && (
              <Card className="p-4">
                <div className="mb-2 font-semibold text-white">Bowling plan</div>
                <div className="mb-3 grid grid-cols-3 gap-2">
                  {BOWL_MODES.map(([k, l, I, d]) => <button key={k} disabled={!!busy} onClick={() => act('BOWL', { mode: k })} className={`rounded-xl border p-2.5 text-left transition ${live.bowlMode === k ? 'border-gold-400/60 bg-gold-400/10' : 'border-white/10 hover:border-white/20'}`}><div className="flex items-center gap-1.5 font-semibold text-white"><I size={15} />{l}</div><div className="mt-0.5 text-[11px] text-slate-400">{d}</div></button>)}
                </div>
                {live.overStart ? (<>
                  <div className="mb-1.5 text-xs text-slate-400">Pick the bowler for over {Math.floor(inn.legal / 6) + 1} (max {inn.isSuper ? 1 : view.maxBowlerOvers} overs each, not the same bowler twice in a row)</div>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {view.teams[inn.bowlKey].xi.filter((p) => live.eligibleBowlers.includes(p.id)).map((p) => {
                      const f = sumBowler(p.id); const sel = live.bowler === p.id;
                      return (
                        <button key={p.id} disabled={!!busy} onClick={() => act('BOWL', { bowlerId: p.id })} className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left text-sm transition ${sel ? 'border-gold-400/60 bg-gold-400/10' : 'border-white/10 hover:border-white/20'}`}>
                          <span><span className="text-slate-100">{p.name}</span>{live.suggestedBowler === p.id && <span className="ml-1.5 text-[10px] text-gold-300">AI pick</span>}<div className="text-[11px] text-slate-500">{(p.bowlingType || '').toLowerCase()} · rating {p.bowlingRating}</div></span>
                          <span className="text-right text-xs tabular-nums text-slate-400">{f ? `${overs(f.legal)}-${f.runs}-${f.wkts}` : '0-0-0'}</span>
                        </button>
                      );
                    })}
                  </div>
                  {live.bowler == null && <div className="mt-2 text-xs text-slate-500">If you don't pick, the AI pick bowls.</div>}
                </>) : <div className="text-xs text-slate-400">Bowler changes are allowed at the start of the next over.</div>}
                {live.aiBatMode && <div className="mt-2 text-xs text-slate-400">Opposition batting approach this over: <b className="text-slate-200">{live.aiBatMode}</b></div>}
              </Card>
            )}
          </div>

          {/* Commentary */}
          <Card className="flex max-h-[760px] flex-col">
            <div className="flex items-center justify-between border-b border-white/[0.06] p-3">
              <div className="font-semibold text-white">Commentary</div>
              <div className="flex items-center gap-1">
                {['hi', 'en'].map((l) => <button key={l} onClick={() => { setLanguage(l); setLang(l); }} className={`chip ${lang === l ? 'border-gold-400/50 text-gold-300' : ''}`}>{l === 'hi' ? 'हिंदी' : 'EN'}</button>)}
                {voiceSupported() && <button className="btn-ghost px-2 py-1" title="Voice" onClick={() => { setVoiceOn(!voice); setVoice(!voice); }}>{voice ? <Volume2 size={15} /> : <VolumeX size={15} />}</button>}
              </div>
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto p-3">
              {feed.length ? feed.map((l, i) => (
                <div key={`${l.n}-${i}`} className={`flex gap-2 text-sm ${i === 0 ? 'text-white' : 'text-slate-300'}`}>
                  {l.over && <span className="w-9 shrink-0 pt-0.5 text-xs tabular-nums text-slate-500">{l.over}</span>}
                  {l.label && <span className={`flex h-6 min-w-[24px] shrink-0 items-center justify-center rounded px-1 text-[11px] font-bold ${l.isWicket ? 'bg-red-500/80 text-white' : l.label === '6' ? 'bg-gold-400 text-ink-950' : l.label === '4' ? 'bg-emerald-500/80 text-white' : 'bg-white/[0.06] text-slate-300'}`}>{l.label}</span>}
                  <span>{l.text}</span>
                </div>
              )) : <div className="text-sm text-slate-500">Commentary starts with the first ball.</div>}
            </div>
          </Card>
        </div>
      )}

      {done && data.summary && tab !== 'card' && (
        <Card className="mt-4"><Scorecard view={view} /></Card>
      )}
      {done && <div className="mt-4 flex gap-2"><Link to={`/season/${id}`} className="btn-primary"><Coins size={16} /> Back to season</Link></div>}

      <Modal open={!!iWonToss} title="You won the toss" onClose={() => {}}>
        <div className="p-5">
          <p className="mb-1 text-sm text-slate-300">Pitch: <b>{view.pitchLabel}</b> · Weather: <b>{view.weatherLabel}</b></p>
          <p className="mb-4 text-xs text-slate-500">Dew and rain usually favour chasing; dry, slow pitches favour batting first.</p>
          <div className="flex gap-2"><button className="btn-primary flex-1" onClick={() => act('TOSS', { decision: 'BAT' })}>Bat first</button><button className="btn-ghost flex-1" onClick={() => act('TOSS', { decision: 'BOWL' })}>Bowl first</button></div>
        </div>
      </Modal>
      {tossPending && !iWonToss && <Card className="p-4 text-sm text-slate-300">{view.teams[view.toss.winner].shortName} won the toss – waiting for their decision…</Card>}
    </div>
  );
}

