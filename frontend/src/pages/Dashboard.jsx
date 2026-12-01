import { Link, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { Plus, Play, Trophy, Trash2, Users, LogIn, PlusCircle, CalendarDays } from 'lucide-react';
import { useApi } from '../hooks/useApi.js';
import { api, errMsg } from '../services/api.js';
import { Card, PageHeader, Loading, ErrorState, EmptyState, Stat } from '../components/ui.jsx';
import TeamBadge from '../components/TeamBadge.jsx';
import { formatCr, fmtDate } from '../utils/format.js';

const STATUS = { READY: 'Not started', RUNNING: 'Live', PAUSED: 'Paused', COMPLETED: 'Completed' };
const STATUS_CLS = { READY: 'text-slate-300', RUNNING: 'text-emerald-300', PAUSED: 'text-amber-300', COMPLETED: 'text-gold-300' };

export function AuctionRow({ a, onDelete }) {
  const nav = useNavigate();
  const done = a.status === 'COMPLETED';
  return (
    <Card className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
      <TeamBadge team={a.humanTeam} size={48} />
      <div className="min-w-0 flex-1">
        <div className="truncate font-semibold text-white">{a.name}</div>
        <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-slate-400">
          <span className={STATUS_CLS[a.status]}>{STATUS[a.status]}</span><span>{a.difficulty.toLowerCase()} AI</span>
          {a.isMultiplayer && <span className="flex items-center gap-1 text-sky-300"><Users size={11} />{a.isHost ? `Host · room ${a.roomCode}` : `Joined ${a.hostName}'s room`}</span>}
          <span>{a.playersSold}/{a.totalSlots} slots filled</span><span>{fmtDate(a.updatedAt)}</span>
        </div>
      </div>
      <div className="flex items-center gap-4 text-sm">
        {done && a.humanTeam?.rank && <div className="text-right"><div className="text-xs text-slate-500">Final rank</div><div className="font-bold text-gold-300">#{a.humanTeam.rank} · {a.humanTeam.overall?.toFixed(1)}</div></div>}
        {!done && <div className="text-right"><div className="text-xs text-slate-500">Your purse</div><div className="font-semibold">{formatCr(a.humanTeam?.purse)}</div></div>}
        {done && <button className="btn-ghost" onClick={() => nav(`/auction/${a.id}/season`)}><CalendarDays size={16} /> Season</button>}
        <button className="btn-primary" onClick={() => nav(done ? `/auction/${a.id}/results` : `/auction/${a.id}`)}>{done ? <><Trophy size={16} /> Results</> : <><Play size={16} /> {a.status === 'READY' ? 'Enter' : 'Resume'}</>}</button>
        {onDelete && a.isHost !== false && <button className="btn-ghost px-3" title="Delete auction" onClick={() => onDelete(a)}><Trash2 size={16} /></button>}
      </div>
    </Card>
  );
}

export default function Dashboard() {
  const user = useSelector((s) => s.auth.user);
  const { data, error, loading, reload } = useApi('/auctions');
  const del = async (a) => {
    if (!window.confirm(`Delete "${a.name}"? This cannot be undone.`)) return;
    try { await api.delete(`/auctions/${a.id}`); reload(); } catch (e) { alert(errMsg(e)); }
  };
  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const auctions = data.auctions;
  const active = auctions.filter((a) => a.status !== 'COMPLETED');
  const done = auctions.filter((a) => a.status === 'COMPLETED');
  const best = done.reduce((b, a) => (a.humanTeam?.rank && (!b || a.humanTeam.rank < b.humanTeam.rank) ? a : b), null);
  return (
    <div>
      <PageHeader eyebrow="Dashboard" title={`Welcome, ${user?.username || 'owner'}`} subtitle="Start a new auction or pick up where you left off." actions={<><Link to="/join" className="btn-ghost"><LogIn size={16} /> Join room</Link><Link to="/new?mode=room" className="btn-ghost"><PlusCircle size={16} /> Create room</Link><Link to="/new" className="btn-primary"><Plus size={16} /> New auction</Link></>} />
      <div className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Auctions" value={auctions.length} />
        <Stat label="In progress" value={active.length} />
        <Stat label="Completed" value={done.length} />
        <Stat label="Best finish" value={best ? `#${best.humanTeam.rank}` : '—'} sub={best ? best.humanTeam.shortName : undefined} accent="text-gold-300" />
      </div>
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-400">In progress</h2>
      <div className="mb-8 space-y-3">
        {active.length ? active.map((a) => <AuctionRow key={a.id} a={a} onDelete={del} />) : <EmptyState title="No auctions in progress" text="Pick a franchise and take on nine AI managers." action={<Link to="/new" className="btn-primary"><Plus size={16} /> New auction</Link>} />}
      </div>
      {done.length > 0 && (<>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-400">Completed</h2>
        <div className="space-y-3">{done.slice(0, 5).map((a) => <AuctionRow key={a.id} a={a} onDelete={del} />)}</div>
        {done.length > 5 && <Link to="/history" className="mt-3 inline-block text-sm text-gold-300 hover:underline">See full history</Link>}
      </>)}
    </div>
  );
}
