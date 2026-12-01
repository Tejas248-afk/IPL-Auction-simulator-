import { useCallback, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Play, FastForward, SkipForward, Trophy, Coins, Star, Award, Calendar, ListOrdered, Zap, Handshake, Users, Crown, Trash2 } from 'lucide-react';
import { useApi } from '../../hooks/useApi.js';
import { useSeasonSocket } from '../../hooks/useSeasonSocket.js';
import { api, errMsg } from '../../services/api.js';
import { Card, PageHeader, Loading, ErrorState, Stat, Spinner } from '../../components/ui.jsx';
import TeamBadge from '../../components/TeamBadge.jsx';
import { formatCr } from '../../utils/format.js';

const fmtOvers = (balls) => (balls == null ? '' : `${Math.floor(balls / 6)}${balls % 6 ? `.${balls % 6}` : ''}`);
const scoreText = (r, w, b) => (r == null ? '' : `${r}/${w} (${fmtOvers(b)})`);
const FORM_CLS = { W: 'bg-emerald-500/80', L: 'bg-red-500/70', N: 'bg-slate-500/70' };
const TABS = [['table', 'Points table', ListOrdered], ['fixtures', 'Fixtures & results', Calendar], ['leaders', 'Leaders', Star], ['awards', 'Awards', Award]];

export default function SeasonHub() {
  const { id } = useParams();
  const nav = useNavigate();
  const { data, error, loading, reload } = useApi(`/seasons/${id}`);
  const [tab, setTab] = useState('table');
  const [busy, setBusy] = useState(null); const [msg, setMsg] = useState(null);
  const refresh = useCallback(() => reload(), [reload]);
  useSeasonSocket(id, { onUpdate: refresh });
  if (loading && !data) return <Loading label="Loading season…" />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const v = data; const s = v.season; const T = v.teams;
  const next = v.fixtures.find((f) => f.id === v.nextFixtureId);
  const myNext = v.fixtures.find((f) => f.id === v.myNextFixtureId);
  const myRow = v.table.find((r) => r.auctionTeamId === v.myTeamId);
  const nextIsMine = next && myNext && next.id === myNext.id;
  const nextHuman = next && (T[next.homeTeamId]?.human || T[next.awayTeamId]?.human);
  const run = async (label, fn) => {
    setBusy(label); setMsg(null);
    try { const r = await fn(); if (r) setMsg(r); await reload(); } catch (e) { setMsg(errMsg(e)); } finally { setBusy(null); }
  };
  const advance = (mode) => run(mode, async () => { const r = await api.post(`/seasons/${id}/advance`, { mode }); return r.data.simulated ? `${r.data.simulated} match${r.data.simulated > 1 ? 'es' : ''} simulated.` : null; });
  const quick = (fid) => run('quick', async () => { const r = await api.post(`/seasons/${id}/fixtures/${fid}/sim`); return r.data.fixture.resultText; });
  const sponsor = (sid) => run('sponsor', async () => { await api.post(`/seasons/${id}/sponsor`, { sponsorId: sid }); return 'Sponsor signed!'; });
  const newSeason = () => run('new', async () => { const r = await api.post('/seasons', { auctionId: s.auctionId }); nav(`/season/${r.data.seasonId}`); });
  const del = () => { if (window.confirm('Delete this season and all its matches?')) run('del', async () => { await api.delete(`/seasons/${id}`); nav('/dashboard'); }); };
  const champion = s.championTeamId && T[s.championTeamId];

  return (
    <div>
      <PageHeader eyebrow={`Season · ${s.isMultiplayer ? 'Multiplayer' : 'Single player'}`} title={s.auctionName}
        subtitle={s.status === 'COMPLETED' ? 'Season complete.' : s.status === 'PLAYOFFS' ? 'Playoffs – top four battle for the trophy.' : `League stage · match ${Math.min(s.nextMatchNo, 70)} of 70`}
        actions={<>
          <Link to={`/season/${id}/squad`} className="btn-ghost"><Users size={16} /> Squad & XI</Link>
          <Link to="/career" className="btn-ghost"><Crown size={16} /> Career</Link>
          {v.isHost && <button className="btn-ghost px-3" title="Delete season" onClick={del}><Trash2 size={16} /></button>}
        </>} />

      {champion && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card mb-6 flex items-center gap-4 overflow-hidden p-5" style={{ background: `linear-gradient(120deg, ${champion.primaryColor}55, transparent)` }}>
          <Trophy className="text-gold-300" size={40} />
          <TeamBadge team={champion} size={56} />
          <div><div className="text-xs uppercase tracking-widest text-gold-300">Champions</div><div className="h-display text-2xl font-bold text-white">{champion.name}</div>
            {s.runnerUpTeamId && <div className="text-sm text-slate-400">Runner-up: {T[s.runnerUpTeamId]?.name}</div>}</div>
          {s.status === 'COMPLETED' && v.isHost && <button className="btn-primary ml-auto" disabled={!!busy} onClick={newSeason}>{busy === 'new' ? <Spinner /> : <Play size={16} />} New season</button>}
        </motion.div>
      )}

      {/* Next match + controls */}
      {s.status !== 'COMPLETED' && next && (
        <Card className="mb-6 p-5">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center">
            <div className="flex flex-1 items-center gap-4">
              <div className="text-center"><TeamBadge team={T[next.homeTeamId]} size={56} /><div className="mt-1 text-xs text-slate-400">{T[next.homeTeamId]?.shortName}{T[next.homeTeamId]?.username ? ` · ${T[next.homeTeamId].username}` : ''}</div></div>
              <div className="flex-1 text-center">
                <div className="text-xs uppercase tracking-widest text-gold-300">{next.stageLabel} · Match {next.matchNo}</div>
                <div className="h-display text-xl font-bold text-white">{T[next.homeTeamId]?.name} <span className="text-slate-500">vs</span> {T[next.awayTeamId]?.name}</div>
                <div className="text-xs text-slate-500">Venue: {T[next.homeTeamId]?.shortName} home ground {next.status === 'LIVE' && <span className="ml-2 chip border-red-500/40 text-red-300">LIVE</span>}</div>
              </div>
              <div className="text-center"><TeamBadge team={T[next.awayTeamId]} size={56} /><div className="mt-1 text-xs text-slate-400">{T[next.awayTeamId]?.shortName}{T[next.awayTeamId]?.username ? ` · ${T[next.awayTeamId].username}` : ''}</div></div>
            </div>
            <div className="flex flex-wrap gap-2 lg:w-[360px] lg:justify-end">
              {nextHuman && (nextIsMine || v.isHost) && <button className="btn-primary" onClick={() => nav(`/season/${id}/match/${next.id}`)}><Play size={16} /> {next.status === 'LIVE' ? 'Resume match' : nextIsMine ? 'Play match' : 'Open match'}</button>}
              {nextHuman && (nextIsMine || v.isHost) && <button className="btn-ghost" disabled={!!busy} onClick={() => quick(next.id)}>{busy === 'quick' ? <Spinner /> : <Zap size={16} />} Quick sim</button>}
              {nextHuman && !nextIsMine && !v.isHost && <div className="text-sm text-slate-400">Waiting for the managers to play this match… <button className="text-gold-300 underline" onClick={() => nav(`/season/${id}/match/${next.id}`)}>watch</button></div>}
              {!nextHuman && (!s.isMultiplayer || v.isHost) && <>
                <button className="btn-primary" disabled={!!busy} onClick={() => advance('TO_MY_MATCH')}>{busy === 'TO_MY_MATCH' ? <Spinner /> : <FastForward size={16} />} Sim to my match</button>
                <button className="btn-ghost" disabled={!!busy} onClick={() => advance('NEXT')}>{busy === 'NEXT' ? <Spinner /> : <SkipForward size={16} />} Next match</button>
              </>}
              {!nextHuman && s.isMultiplayer && !v.isHost && <div className="text-sm text-slate-400">The host simulates the AI matches.</div>}
              {v.isHost && <button className="btn-ghost" disabled={!!busy} title="Auto-play every remaining match, including yours" onClick={() => { if (window.confirm('Simulate the rest of the season, including your own matches?')) advance('ALL'); }}>{busy === 'ALL' ? <Spinner /> : <FastForward size={16} />} Sim season</button>}
            </div>
          </div>
          {msg && <div className="mt-3 text-sm text-slate-300">{msg}</div>}
        </Card>
      )}

      {/* Manager strip */}
      {v.career && (
        <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-5">
          <Stat label="Position" value={myRow ? `#${myRow.pos}` : '—'} sub={myRow ? `${myRow.points} pts · NRR ${myRow.nrr >= 0 ? '+' : ''}${myRow.nrr.toFixed(3)}` : ''} accent="text-gold-300" />
          <Stat label="Record" value={myRow ? `${myRow.won}-${myRow.lost}${myRow.noResult ? `-${myRow.noResult}` : ''}` : '—'} sub="W-L(-NR)" />
          <Stat label="Coins" value={<span className="flex items-center gap-1"><Coins size={16} className="text-gold-300" />{v.career.coins.toLocaleString('en-IN')}</span>} sub="earned from matches & sponsors" />
          <Stat label="Manager level" value={`Lv ${v.career.level}`} sub={v.career.title} />
          <Stat label="Facilities" value={`T${v.career.trainingLevel} · S${v.career.stadiumLevel}`} sub={<Link to="/career" className="text-gold-300">Upgrade →</Link>} />
        </div>
      )}

      {v.sponsorOffers && s.status !== 'COMPLETED' && (
        <Card className="mb-6 p-5">
          <div className="mb-3 flex items-center gap-2 font-semibold text-white"><Handshake size={18} className="text-gold-300" /> Choose a sponsor for this season</div>
          <div className="grid gap-3 md:grid-cols-3">
            {v.sponsorOffers.map((o) => (
              <button key={o.id} disabled={!!busy} onClick={() => sponsor(o.id)} className="rounded-xl border border-white/10 p-4 text-left transition hover:border-gold-400/50 hover:bg-gold-400/5">
                <div className="font-semibold text-white">{o.name}</div>
                <div className="mt-1 text-xs text-slate-400">{o.desc}</div>
                <div className="mt-3 text-sm text-slate-200">{o.perMatch} coins / match</div>
                <div className="text-sm text-gold-300">+{o.bonus} bonus {o.goal.type === 'WINS' ? `for ${o.goal.target}+ wins` : o.goal.type === 'PLAYOFFS' ? 'for reaching playoffs' : 'for winning the title'}</div>
              </button>
            ))}
          </div>
        </Card>
      )}
      {v.sponsor && <div className="mb-4 text-xs text-slate-400">Sponsor: <span className="text-slate-200">{v.sponsor.name}</span> · {v.sponsor.perMatch} coins/match · bonus {v.sponsor.bonus}</div>}

      <div className="mb-4 flex gap-1 overflow-x-auto">
        {TABS.map(([k, l, I]) => <button key={k} onClick={() => setTab(k)} className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold ${tab === k ? 'bg-gold-400/15 text-gold-300' : 'text-slate-400 hover:text-slate-200'}`}><I size={15} />{l}</button>)}
      </div>

      {tab === 'table' && <PointsTable v={v} />}
      {tab === 'fixtures' && <Fixtures v={v} id={id} />}
      {tab === 'leaders' && <Leaders v={v} />}
      {tab === 'awards' && <Awards v={v} />}
    </div>
  );
}

function PointsTable({ v }) {
  return (
    <Card className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead><tr className="border-b border-white/[0.06] text-left text-xs uppercase tracking-wider text-slate-500">
          <th className="p-3">#</th><th className="p-3">Team</th><th className="p-3 text-center">P</th><th className="p-3 text-center">W</th><th className="p-3 text-center">L</th><th className="p-3 text-center">NR</th><th className="p-3 text-center">Pts</th><th className="p-3 text-right">NRR</th><th className="p-3">Form</th>
        </tr></thead>
        <tbody>
          {v.table.map((r) => (
            <tr key={r.auctionTeamId} className={`border-b border-white/[0.04] ${r.auctionTeamId === v.myTeamId ? 'bg-gold-400/[0.07]' : ''} ${r.pos === 4 ? 'border-b-2 border-b-gold-400/40' : ''}`}>
              <td className="p-3 font-semibold text-slate-400">{r.pos}</td>
              <td className="p-3"><div className="flex items-center gap-2.5"><TeamBadge team={r} size={30} /><div><div className="font-semibold text-white">{r.name}</div><div className="text-[11px] text-slate-500">Group {r.group}{r.username ? ` · ${r.username}` : ' · AI'}{r.finish && r.finish !== 'LEAGUE' ? ` · ${r.finish.replace('_', ' ')}` : ''}</div></div></div></td>
              <td className="p-3 text-center tabular-nums">{r.played}</td><td className="p-3 text-center tabular-nums">{r.won}</td><td className="p-3 text-center tabular-nums">{r.lost}</td><td className="p-3 text-center tabular-nums">{r.noResult}</td>
              <td className="p-3 text-center font-bold tabular-nums text-white">{r.points}</td>
              <td className={`p-3 text-right tabular-nums ${r.nrr >= 0 ? 'text-emerald-300' : 'text-red-300'}`}>{r.nrr >= 0 ? '+' : ''}{r.nrr.toFixed(3)}</td>
              <td className="p-3"><div className="flex gap-1">{r.form.split('').map((c, i) => <span key={i} className={`flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold text-white ${FORM_CLS[c]}`}>{c}</span>)}</div></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="p-3 text-xs text-slate-500">Top four qualify for the playoffs. Tie-break: points, then net run rate (a side bowled out counts its full quota of overs, like the IPL).</div>
    </Card>
  );
}

function Fixtures({ v, id }) {
  const T = v.teams;
  const [filter, setFilter] = useState('all');
  const list = v.fixtures.filter((f) => filter === 'all' || (filter === 'mine' ? (f.homeTeamId === v.myTeamId || f.awayTeamId === v.myTeamId) : filter === 'done' ? f.status === 'DONE' : f.status !== 'DONE'));
  return (
    <div>
      <div className="mb-3 flex gap-2 text-xs">{['all', 'mine', 'done', 'upcoming'].map((k) => <button key={k} onClick={() => setFilter(k)} className={`chip ${filter === k ? 'border-gold-400/50 text-gold-300' : ''}`}>{k}</button>)}</div>
      <div className="space-y-2">
        {list.map((f) => {
          const mine = f.homeTeamId === v.myTeamId || f.awayTeamId === v.myTeamId;
          return (
            <Link key={f.id} to={`/season/${id}/match/${f.id}`} className={`card flex flex-wrap items-center gap-3 p-3 text-sm transition hover:border-white/20 ${mine ? 'ring-1 ring-gold-400/30' : ''}`}>
              <div className="w-20 text-xs text-slate-500">#{f.matchNo}<div className={f.stage !== 'LEAGUE' ? 'font-semibold text-gold-300' : ''}>{f.stageLabel}</div></div>
              <div className="flex min-w-[220px] flex-1 items-center gap-2">
                <TeamBadge team={T[f.homeTeamId]} size={26} /><span className={f.winnerTeamId === f.homeTeamId ? 'font-semibold text-white' : 'text-slate-300'}>{T[f.homeTeamId]?.shortName}</span>
                <span className="tabular-nums text-slate-400">{scoreText(f.homeRuns, f.homeWkts, f.homeBalls)}</span>
                <span className="text-slate-600">v</span>
                <TeamBadge team={T[f.awayTeamId]} size={26} /><span className={f.winnerTeamId === f.awayTeamId ? 'font-semibold text-white' : 'text-slate-300'}>{T[f.awayTeamId]?.shortName}</span>
                <span className="tabular-nums text-slate-400">{scoreText(f.awayRuns, f.awayWkts, f.awayBalls)}</span>
              </div>
              <div className="text-xs text-slate-400">{f.status === 'DONE' ? <>{f.resultText}{f.potmName && <span className="ml-2 text-gold-300">★ {f.potmName}</span>}</> : f.status === 'LIVE' ? <span className="text-red-300">LIVE</span> : 'Scheduled'}</div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

function Leaders({ v }) {
  const L = v.leaders;
  const col = (title, rows, unit, sub) => (
    <Card className="p-4">
      <div className="mb-3 font-semibold text-white">{title}</div>
      {rows.length ? rows.map((r, i) => (
        <Link key={r.playerId} to={`/players/${r.playerId}`} className="flex items-center gap-3 border-b border-white/[0.04] py-2 text-sm last:border-0">
          <span className={`w-5 text-center font-bold ${i === 0 ? 'text-gold-300' : 'text-slate-500'}`}>{i + 1}</span>
          <div className="flex-1"><div className="text-slate-100">{r.name}</div><div className="text-[11px] text-slate-500">{r.team} · {r.matches} m{sub ? ` · ${sub(r)}` : ''}</div></div>
          <span className="font-bold tabular-nums text-white">{r.value}</span><span className="text-xs text-slate-500">{unit}</span>
        </Link>
      )) : <div className="text-sm text-slate-500">No matches yet.</div>}
    </Card>
  );
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {col('Orange Cap race', L.runs, 'runs', (r) => `SR ${r.sr} · HS ${r.hs}`)}
      {col('Purple Cap race', L.wickets, 'wkts', (r) => `econ ${r.econ}`)}
      {col('MVP (impact points)', L.mvp, 'pts')}
    </div>
  );
}

const AWARD_META = [
  ['orangeCap', 'Orange Cap', 'text-orange-300'], ['purpleCap', 'Purple Cap', 'text-purple-300'], ['mvp', 'Most Valuable Player', 'text-gold-300'],
  ['playerOfSeason', 'Player of the Season', 'text-gold-300'], ['emerging', 'Emerging Player', 'text-emerald-300'], ['mostSixes', 'Most Sixes', 'text-sky-300'],
  ['bestBuy', 'Best Buy of the Auction', 'text-emerald-300'], ['flop', 'Flop of the Season', 'text-red-300'],
];
function Awards({ v }) {
  const a = v.season.awards;
  if (!a) return <Card className="p-6 text-sm text-slate-400">Awards are presented when the final is over. Follow the Leaders tab for the races so far.</Card>;
  const T = v.teams;
  return (
    <div>
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {AWARD_META.map(([k, label, cls]) => a[k] && (
          <Card key={k} className="p-4">
            <div className={`text-xs font-semibold uppercase tracking-wider ${cls}`}>{label}</div>
            <div className="mt-1 font-semibold text-white">{a[k].name}</div>
            <div className="text-xs text-slate-400">{T[a[k].auctionTeamId]?.shortName} · {a[k].detail}</div>
            {(k === 'bestBuy' || k === 'flop') && a[k].value != null && <div className="mt-1 text-xs text-slate-500">Bought for {formatCr(a[k].value)}</div>}
          </Card>
        ))}
      </div>
      <Card className="p-4">
        <div className="mb-3 font-semibold text-white">Team of the Season</div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {a.teamOfSeason.map((p, i) => <div key={p.playerId} className="flex items-center gap-2 text-sm"><span className="w-5 text-slate-500">{i + 1}</span><span className="flex-1 text-slate-100">{p.name}</span><span className="text-xs text-slate-500">{T[p.auctionTeamId]?.shortName} · {p.points} pts</span></div>)}
        </div>
      </Card>
    </div>
  );
}
