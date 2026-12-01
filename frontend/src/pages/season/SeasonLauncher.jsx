import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CalendarDays, Play, Trophy, Swords, Users, Gauge, Coins } from 'lucide-react';
import { api, errMsg } from '../../services/api.js';
import { Card, PageHeader, Loading, ErrorState, Spinner } from '../../components/ui.jsx';
import { fmtDate } from '../../utils/format.js';

const FEATURES = [
  [Swords, 'Ball-by-ball cricket', 'Real IPL ball-by-ball data drives every delivery. Choose Defend / Normal / Attack / Loft, pick bowlers and plans.'],
  [Gauge, 'Your pace', 'Next ball, play an over, simulate an innings or the whole match – or quick-sim and jump to the result.'],
  [CalendarDays, 'IPL format', '70 league matches in two groups, points table with NRR, Qualifier 1, Eliminator, Qualifier 2 and the Final.'],
  [Coins, 'Career', 'Earn coins and XP, sign sponsors, upgrade training and your stadium. Form and injuries change every week.'],
];

/** /auction/:id/season – opens the active season of an auction or starts a new one. */
export default function SeasonLauncher() {
  const { id } = useParams();
  const nav = useNavigate();
  const [seasons, setSeasons] = useState(null); const [err, setErr] = useState(null); const [busy, setBusy] = useState(false);
  const [auction, setAuction] = useState(null);
  useEffect(() => {
    Promise.all([api.get(`/seasons/auction/${id}`), api.get(`/auctions/${id}/state`)])
      .then(([s, a]) => {
        setAuction(a.data.state);
        const active = s.data.seasons.find((x) => x.status !== 'COMPLETED');
        if (active) nav(`/season/${active.id}`, { replace: true }); else setSeasons(s.data.seasons);
      }).catch((e) => setErr(errMsg(e)));
  }, [id, nav]);
  const start = async () => {
    setBusy(true); setErr(null);
    try { const r = await api.post('/seasons', { auctionId: Number(id) }); nav(`/season/${r.data.seasonId}`); } catch (e) { setErr(errMsg(e)); setBusy(false); }
  };
  if (err && !seasons) return <ErrorState message={err} />;
  if (!seasons) return <Loading label="Loading season…" />;
  const completed = auction?.status === 'COMPLETED';
  return (
    <div>
      <PageHeader eyebrow="Season mode" title="Take your squad into a full season" subtitle="The squads from this auction play a complete IPL-style season. You manage your franchise match by match." />
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map(([I, t, d]) => <Card key={t} className="p-4"><I className="mb-2 text-gold-300" size={20} /><div className="font-semibold text-white">{t}</div><div className="mt-1 text-xs text-slate-400">{d}</div></Card>)}
      </div>
      <Card className="mb-6 p-5">
        {!completed ? <div className="text-sm text-slate-300">Finish the auction first – the season uses the final squads. <Link to={`/auction/${id}`} className="text-gold-300 underline">Back to the auction</Link></div> : (
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn-primary" disabled={busy} onClick={start}>{busy ? <Spinner /> : <Play size={16} />} Start {seasons.length ? 'a new' : 'the'} season</button>
            {auction?.roomCode && <span className="flex items-center gap-1 text-xs text-slate-400"><Users size={13} /> Multiplayer room – only the host can start the season; everyone in the room plays their own franchise and head-to-head matches.</span>}
          </div>
        )}
        {err && <div className="mt-3 text-sm text-red-300">{err}</div>}
      </Card>
      {seasons.length > 0 && <>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-400">Past seasons</h2>
        <div className="space-y-2">{seasons.map((s) => <Link key={s.id} to={`/season/${s.id}`} className="card flex items-center gap-3 p-3 text-sm hover:border-white/20"><Trophy size={16} className="text-gold-300" />Season #{s.id}<span className="text-slate-400">{s.status.toLowerCase()}</span><span className="ml-auto text-xs text-slate-500">{fmtDate(s.createdAt)}</span></Link>)}</div>
      </>}
    </div>
  );
}
