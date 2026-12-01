import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Plane } from 'lucide-react';
import { useApi } from '../hooks/useApi.js';
import { Card, Loading, ErrorState, ScoreBar } from '../components/ui.jsx';
import PlayerAvatar from '../components/PlayerAvatar.jsx';
import PlayerStats from '../components/PlayerStats.jsx';
import { formatCr, ROLE_LABEL, CATEGORY_LABEL, POSITION_LABEL, ratingColor, fmtDate } from '../utils/format.js';

export default function PlayerDetail() {
  const { id } = useParams();
  const { data, error, loading, reload } = useApi(`/players/${id}`);
  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const p = data.player;
  const info = [['Country', p.country], ['Nationality', p.nationality], ['Date of birth', p.dateOfBirth || 'Not verified'], ['Role', ROLE_LABEL[p.role]], ['Batting', `${p.battingStyle || '—'} · ${POSITION_LABEL[p.battingPosition]}`], ['Bowling', p.bowlingStyle || 'Does not bowl'], ['Category', CATEGORY_LABEL[p.category]], ['Base price', formatCr(p.basePrice)], ['Capped status', p.isUncapped ? 'Uncapped' : 'Capped']];
  return (
    <div>
      <Link to="/players" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white"><ArrowLeft size={14} /> Player database</Link>
      <Card className="card-pad mb-5 flex flex-col gap-5 sm:flex-row sm:items-center">
        <PlayerAvatar player={p} size={104} />
        <div className="flex-1">
          <h1 className="h-display text-4xl font-bold text-white">{p.fullName}</h1>
          <div className="mt-2 flex flex-wrap gap-1.5"><span className="chip">{p.country}</span><span className="chip">{ROLE_LABEL[p.role]}</span>{p.isOverseas && <span className="chip text-sky-300"><Plane size={10} /> Overseas</span>}{p.isUncapped && <span className="chip text-emerald-300">Uncapped</span>}</div>
        </div>
        <div className="text-right"><div className="text-xs uppercase tracking-wider text-slate-500">Game rating</div><div className={`text-5xl font-bold ${ratingColor(p.overallRating)}`}>{p.overallRating}</div><div className="text-xs text-slate-500">Base {formatCr(p.basePrice)}</div></div>
      </Card>
      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="card-pad lg:col-span-2">
          <h2 className="mb-3 font-semibold text-white">IPL statistics</h2>
          <PlayerStats player={p} />
          <div className="mt-4 grid gap-2 text-xs text-slate-400 sm:grid-cols-3">
            <div>Source: <span className="text-slate-200">{p.statsSource || 'Not available'}</span></div>
            <div>Reference season: <span className="text-slate-200">{p.statsReferenceSeason || 'Not available'}</span></div>
            <div>Last updated: <span className="text-slate-200">{p.statsLastUpdated || 'Not available'}</span></div>
          </div>
          <div className="mt-2 text-xs text-slate-400">Recent form: <span className="text-slate-200">{p.recentForm || 'Not available'}</span></div>
          <h2 className="mb-3 mt-6 font-semibold text-white">Profile</h2>
          <div className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">{info.map(([k, v]) => <div key={k} className="flex justify-between border-b border-white/[0.04] pb-1.5"><span className="text-slate-400">{k}</span><span className="text-slate-200">{v}</span></div>)}</div>
        </Card>
        <div className="space-y-5">
          <Card className="card-pad">
            <h2 className="mb-1 font-semibold text-white">Game ratings</h2>
            <p className="mb-4 text-xs text-slate-500">{p.ratingSource}. Used only by the game engine.</p>
            <div className="space-y-3">
              <ScoreBar label="Batting" value={p.battingRating} color="#38bdf8" />
              <ScoreBar label="Bowling" value={p.bowlingRating} color="#34d399" />
              {p.role === 'WICKETKEEPER' && <ScoreBar label="Wicketkeeping" value={p.keepingRating} color="#fbbf24" />}
              <ScoreBar label="Fielding" value={p.fieldingRating} color="#a78bfa" />
              {p.formRating != null ? <ScoreBar label="Form" value={p.formRating} color="#f472b6" /> : <div className="text-xs text-slate-500">Form rating: not enough IPL 2026 data</div>}
            </div>
          </Card>
          <Card className="card-pad">
            <h2 className="mb-3 font-semibold text-white">Your auction history</h2>
            {data.purchases.length ? data.purchases.map((x, i) => <Link key={i} to={`/auction/${x.auctionId}/teams`} className="flex justify-between border-b border-white/[0.04] py-1.5 text-sm hover:text-gold-200"><span className="truncate text-slate-300">{x.auctionName}</span><span className="shrink-0 font-semibold">{x.team} · {formatCr(x.price)}</span></Link>) : <div className="text-sm text-slate-500">Not bought in any of your auctions yet.</div>}
            <div className="mt-3 text-[10px] text-slate-600">Profile updated {fmtDate(p.updatedAt)}</div>
          </Card>
        </div>
      </div>
    </div>
  );
}
