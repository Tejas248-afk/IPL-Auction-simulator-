import { Link, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Trophy, Crown, Medal } from 'lucide-react';
import { useApi } from '../hooks/useApi.js';
import { Card, PageHeader, Loading, ErrorState } from '../components/ui.jsx';
import TeamBadge from '../components/TeamBadge.jsx';
import { HBars } from '../components/Charts.jsx';
import { formatCr, teamAccent } from '../utils/format.js';

export function useResults(id) { return useApi(`/auctions/${id}/results`); }

export function NotComplete({ id }) {
  return <Card className="card-pad mx-auto max-w-lg py-10 text-center"><Trophy className="mx-auto mb-3 text-slate-500" /><div className="font-semibold text-white">Results unlock when the auction ends</div><p className="mt-1 text-sm text-slate-400">Finish bidding (or simulate to the end) to see rankings, analysis and best XIs.</p><Link to={`/auction/${id}`} className="btn-primary mt-5">Go to the auction</Link></Card>;
}

function Podium({ t, place }) {
  const h = { 1: 'sm:h-64', 2: 'sm:h-52', 3: 'sm:h-44' }[place];
  const Icon = place === 1 ? Crown : Medal;
  return (
    <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: place === 1 ? 0.5 : place === 2 ? 0.2 : 0.35 }} className={`card relative flex flex-col items-center justify-end overflow-hidden p-5 text-center ${h} ${place === 1 ? 'border-gold-400/50 sm:order-2' : place === 2 ? 'sm:order-1' : 'sm:order-3'}`}>
      <div className="absolute inset-0 opacity-25" style={{ background: `radial-gradient(300px 200px at 50% 100%, ${t.team.primaryColor}, transparent 70%)` }} />
      {place === 1 && <motion.div initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ delay: 0.9, type: 'spring', stiffness: 200 }} className="absolute top-4"><Trophy size={44} className="text-gold-300 drop-shadow-[0_0_18px_rgba(232,194,90,0.6)]" /></motion.div>}
      <div className="relative"><Icon size={16} className={`mx-auto mb-2 ${place === 1 ? 'text-gold-300' : place === 2 ? 'text-slate-300' : 'text-amber-600'}`} /><TeamBadge team={t.team} size={place === 1 ? 64 : 52} className="mx-auto" />
        <div className="mt-2 font-semibold text-white">{t.team.name}{t.isMine ? <span className="ml-1 text-gold-300">(You)</span> : t.owner ? <span className="ml-1 text-sky-300">({t.owner})</span> : null}</div>
        <div className="h-display text-4xl font-bold text-white">{t.ranking.overall.toFixed(1)}</div>
        <div className="text-xs uppercase tracking-wider text-slate-400">{['Champion squad', 'Second-best squad', 'Third-best squad'][place - 1]}</div></div>
    </motion.div>
  );
}

export default function Results() {
  const { id } = useParams();
  const { data, error, loading, reload } = useResults(id);
  if (loading) return <Loading label="Crunching squad ratings…" />;
  if (error) return /complete/i.test(error) ? <NotComplete id={id} /> : <ErrorState message={error} onRetry={reload} />;
  const { teams, leaderboards: lb } = data;
  const me = teams.find((t) => t.isMine);
  return (
    <div>
      <PageHeader eyebrow={data.auction.name} title="Final auction results" subtitle={me ? `You finished #${me.ranking.rank} of 10 with a squad rating of ${me.ranking.overall.toFixed(1)}.` : 'Final standings'} actions={<><Link to={`/auction/${id}/rankings`} className="btn-ghost">Ranking breakdown</Link><Link to={`/auction/${id}/xi`} className="btn-ghost">Best XIs</Link><Link to={`/auction/${id}/season`} className="btn-primary">Play the season →</Link></>} />
      <div className="mb-8 grid gap-4 sm:grid-cols-3 sm:items-end">{teams.slice(0, 3).map((t, i) => <Podium key={t.auctionTeamId} t={t} place={i + 1} />)}</div>

      <Card className="mb-8 overflow-x-auto">
        <table className="table-base">
          <thead><tr><th>#</th><th>Team</th><th className="text-right">Overall</th><th className="text-right">Batting</th><th className="text-right">Bowling</th><th className="text-right">All-round</th><th className="text-right">Balance</th><th>Most expensive</th><th>Best value</th><th className="text-right">Spent</th><th className="text-right">Left</th></tr></thead>
          <tbody>
            {teams.map((t) => (
              <tr key={t.auctionTeamId} className={t.isMine ? 'bg-gold-400/[0.06]' : ''}>
                <td className="font-bold text-slate-300">{t.ranking.rank}</td>
                <td><div className="flex items-center gap-2"><TeamBadge team={t.team} size={28} /><span className="font-medium">{t.team.shortName}{t.isMine ? <span className="ml-1 text-[10px] text-gold-300">YOU</span> : t.owner ? <span className="ml-1 text-[10px] text-sky-300">{t.owner}</span> : null}</span></div></td>
                <td className="text-right text-base font-bold text-white">{t.ranking.overall.toFixed(1)}</td>
                <td className="text-right tabular-nums">{t.ranking.batting.toFixed(1)}</td><td className="text-right tabular-nums">{t.ranking.bowling.toFixed(1)}</td><td className="text-right tabular-nums">{t.ranking.allRounder.toFixed(1)}</td><td className="text-right tabular-nums">{t.ranking.balance.toFixed(1)}</td>
                <td className="text-xs">{t.mostExpensive ? <>{t.mostExpensive.fullName} <span className="text-gold-300">{formatCr(t.mostExpensive.price)}</span></> : '—'}</td>
                <td className="text-xs">{t.bestValue ? <>{t.bestValue.fullName} <span className="text-emerald-300">{formatCr(t.bestValue.price)}</span></> : '—'}</td>
                <td className="text-right tabular-nums">{formatCr(t.spent)}</td><td className="text-right tabular-nums text-slate-400">{formatCr(t.purse)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="card-pad"><h3 className="mb-3 font-semibold text-white">Most expensive players</h3>
          {lb.mostExpensive.map((p, i) => <div key={p.id} className="flex items-center gap-3 border-b border-white/[0.04] py-2 text-sm"><span className="w-5 text-slate-500">{i + 1}</span><Link to={`/players/${p.id}`} className="flex-1 font-medium hover:text-gold-200">{p.fullName}</Link><span className="text-xs text-slate-400" style={{ color: p.teamColor }}>{p.teamShort}</span><span className="w-20 text-right font-bold text-gold-300">{formatCr(p.price)}</span></div>)}</Card>
        <Card className="card-pad"><h3 className="mb-1 font-semibold text-white">Best-value purchases</h3><p className="mb-2 text-xs text-slate-500">Value index = rating-based market value ÷ price paid.</p>
          {lb.bestValue.map((p, i) => <div key={p.id} className="flex items-center gap-3 border-b border-white/[0.04] py-2 text-sm"><span className="w-5 text-slate-500">{i + 1}</span><Link to={`/players/${p.id}`} className="flex-1 font-medium hover:text-gold-200">{p.fullName} <span className="text-xs text-slate-500">({p.overallRating})</span></Link><span className="text-xs text-slate-400">{p.teamShort}</span><span className="w-16 text-right">{formatCr(p.price)}</span><span className="w-12 text-right font-bold text-emerald-300">{p.valueIndex}x</span></div>)}</Card>
        <Card className="card-pad"><h3 className="mb-3 font-semibold text-white">Highest spending teams</h3><HBars data={lb.highestSpending.map((t) => ({ label: t.team.shortName, value: t.spent, color: teamAccent(t.team) }))} format={(v) => formatCr(v)} /></Card>
        <Card className="card-pad"><h3 className="mb-3 font-semibold text-white">Remaining purse</h3><HBars data={lb.remainingPurse.map((t) => ({ label: t.team.shortName, value: t.purse, color: '#64748b' }))} format={(v) => formatCr(v)} /></Card>
        <Card className="card-pad lg:col-span-2"><h3 className="mb-3 font-semibold text-white">Team strength leaderboard</h3><HBars max={100} data={lb.teamStrength.map((t) => ({ label: t.team.shortName, value: t.overall, color: '#e8c25a' }))} format={(v) => `${v.toFixed(1)} / 100`} /></Card>
      </div>
    </div>
  );
}
