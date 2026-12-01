import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Users, LogIn, ArrowRight, User, Bot, PlusCircle } from 'lucide-react';
import { api, errMsg } from '../services/api.js';
import { Card, PageHeader, Alert, Spinner } from '../components/ui.jsx';
import TeamBadge from '../components/TeamBadge.jsx';
import { formatCr } from '../utils/format.js';

export default function JoinRoom() {
  const { code: codeParam } = useParams();
  const nav = useNavigate();
  const [code, setCode] = useState((codeParam || '').toUpperCase());
  const [room, setRoom] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);

  const find = async (c = code) => {
    setErr(null); setRoom(null);
    const clean = c.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(clean)) { setErr('Room codes have 6 letters/numbers.'); return; }
    setBusy(true);
    try { setRoom((await api.get(`/rooms/${clean}`)).data.room); } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };
  useEffect(() => { if (codeParam) find(codeParam); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codeParam]);

  const join = async (teamCode) => {
    setBusy(true); setErr(null);
    try { const r = await api.post(`/rooms/${room.code}/join`, { teamCode }); nav(`/auction/${r.data.auctionId}`); } catch (e) { setErr(errMsg(e)); find(room.code); } finally { setBusy(false); }
  };

  return (
    <div>
      <PageHeader eyebrow="Multiplayer" title="Join a room" subtitle="Enter the 6-character code your friend shared, then pick a free franchise. Rooms can be joined until the host starts the auction." actions={<Link to="/new?mode=room" className="btn-ghost"><PlusCircle size={16} /> Create a room instead</Link>} />
      <Card className="card-pad mb-6 max-w-xl">
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); find(); }}>
          <input className="input h-display text-center text-2xl font-bold tracking-[0.35em] uppercase" maxLength={6} placeholder="ABC123" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} aria-label="Room code" autoFocus />
          <button className="btn-primary shrink-0" disabled={busy}>{busy ? <Spinner /> : <LogIn size={16} />} Find room</button>
        </form>
        {err && <div className="mt-3"><Alert>{err}</Alert></div>}
      </Card>
      {room && (
        <div>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Users className="text-sky-300" />
            <div><div className="font-semibold text-white">{room.name}</div><div className="text-xs text-slate-400">Host: {room.host} · {room.difficulty.toLowerCase()} AI · {formatCr(room.startingPurse)} purse · {room.squadSize}-player squads</div></div>
            {room.joined && <Link to={`/auction/${room.auctionId}`} className="btn-primary ml-auto">Open auction <ArrowRight size={16} /></Link>}
          </div>
          {room.status !== 'READY' && !room.joined && <div className="mb-4"><Alert type="info">This auction has already started, so new players can't join.</Alert></div>}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {room.teams.map((t) => {
              const canPick = t.available && !room.joined && room.status === 'READY';
              return (
                <button key={t.team.code} disabled={!canPick || busy} onClick={() => join(t.team.code)}
                  className={`card flex flex-col items-center gap-2 p-4 text-center transition ${canPick ? 'hover:-translate-y-0.5 hover:border-gold-400/50' : 'opacity-60'} ${t.isMine ? 'border-gold-400/60' : ''}`}>
                  <TeamBadge team={t.team} size={48} />
                  <div className="text-sm font-semibold text-white">{t.team.shortName}</div>
                  <div className="text-[11px] text-slate-400">{t.owner ? <span className="flex items-center gap-1 text-sky-200"><User size={11} />{t.owner}{t.isMine && ' (you)'}</span> : <span className="flex items-center gap-1"><Bot size={11} />AI – {canPick ? 'pick me' : 'free'}</span>}</div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
