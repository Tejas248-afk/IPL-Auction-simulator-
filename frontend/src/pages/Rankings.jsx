import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { ThumbsUp, ThumbsDown, Info } from 'lucide-react';
import { useResults, NotComplete } from './Results.jsx';
import { Card, PageHeader, Loading, ErrorState, ScoreBar } from '../components/ui.jsx';
import TeamBadge from '../components/TeamBadge.jsx';
import { Radar } from '../components/Charts.jsx';
import { formatCr, teamAccent } from '../utils/format.js';

const KEYS = [['batting', 'Batting'], ['bowling', 'Bowling'], ['allRounder', 'All-rounders'], ['wicketkeeping', 'Wicketkeeping'], ['form', 'Recent form'], ['balance', 'Squad balance'], ['bench', 'Bench']];

export default function Rankings() {
  const { id } = useParams();
  const { data, error, loading, reload } = useResults(id);
  const [sel, setSel] = useState(null);
  if (loading) return <Loading />;
  if (error) return /complete/i.test(error) ? <NotComplete id={id} /> : <ErrorState message={error} onRetry={reload} />;
  const t = data.teams.find((x) => x.auctionTeamId === sel) || data.teams[0];
  const w = data.auction.scoringWeights;
  const d = t.analysis?.details || {};
  const color = teamAccent(t.team);
  return (
    <div>
      <PageHeader eyebrow="AI squad rankings" title="Ranking breakdown" subtitle="Scores come from a transparent JavaScript formula applied to player game ratings. Explanations are generated from those scores – no language model invents numbers." />
      <Card className="card-pad mb-5">
        <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400"><Info size={14} /> Scoring weights</div>
        <div className="flex flex-wrap gap-2">{KEYS.map(([k, l]) => <span key={k} className="chip">{l} <b className="text-white">{w[k]}%</b></span>)}</div>
      </Card>
      <div className="grid gap-5 lg:grid-cols-[280px_1fr]">
        <div className="space-y-1.5">
          {data.teams.map((x) => (
            <button key={x.auctionTeamId} onClick={() => setSel(x.auctionTeamId)} className={`flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition ${t.auctionTeamId === x.auctionTeamId ? 'border-gold-400/60 bg-gold-400/10' : 'border-white/[0.06] bg-white/[0.02] hover:border-white/15'}`}>
              <span className="w-6 text-center font-bold text-slate-400">{x.ranking.rank}</span><TeamBadge team={x.team} size={30} /><span className="flex-1 text-sm font-medium">{x.team.shortName}{x.isMine ? <span className="ml-1 text-[10px] text-gold-300">YOU</span> : x.owner ? <span className="ml-1 text-[10px] text-sky-300">{x.owner}</span> : null}</span><span className="font-bold tabular-nums">{x.ranking.overall.toFixed(1)}</span>
            </button>
          ))}
        </div>
        <div className="space-y-5">
          <Card className="card-pad">
            <div className="mb-4 flex flex-wrap items-center gap-4"><TeamBadge team={t.team} size={56} /><div className="flex-1"><div className="text-xs text-slate-500">Rank #{t.ranking.rank}</div><div className="text-2xl font-semibold text-white">{t.team.name}</div></div><div className="text-right"><div className="text-xs uppercase tracking-wider text-slate-500">Overall</div><div className="h-display text-5xl font-bold text-gold-300">{t.ranking.overall.toFixed(1)}</div></div></div>
            <p className="rounded-xl bg-white/[0.03] p-4 text-sm leading-relaxed text-slate-300">{t.analysis?.explanation}</p>
          </Card>
          <div className="grid gap-5 md:grid-cols-2">
            <Card className="card-pad space-y-3">
              <h3 className="font-semibold text-white">Score breakdown</h3>
              {KEYS.map(([k, l]) => <ScoreBar key={k} label={`${l} (${w[k]}%)`} value={t.ranking[k]} color={color} hint={d.leagueAverage ? `avg ${d.leagueAverage[k]}` : undefined} />)}
              {d.dataCompleteness && !d.dataCompleteness.formAvailable && <p className="text-[11px] text-amber-300/80">Recent-form data unavailable – a neutral 50 is applied to every team.</p>}
            </Card>
            <Card className="card-pad flex flex-col items-center">
              <h3 className="mb-2 self-start font-semibold text-white">Profile</h3>
              <Radar values={KEYS.map(([k]) => t.ranking[k])} labels={['Batting', 'Bowling', 'All-round', 'Keeping', 'Form', 'Balance', 'Bench']} color={color} size={250} />
            </Card>
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <Card className="card-pad"><h3 className="mb-3 flex items-center gap-2 font-semibold text-emerald-300"><ThumbsUp size={16} /> Biggest strengths</h3><ul className="space-y-2 text-sm text-slate-300">{t.analysis?.strengths.map((s) => <li key={s}>• {s}</li>)}</ul></Card>
            <Card className="card-pad"><h3 className="mb-3 flex items-center gap-2 font-semibold text-red-300"><ThumbsDown size={16} /> Biggest weaknesses</h3><ul className="space-y-2 text-sm text-slate-300">{t.analysis?.weaknesses.map((s) => <li key={s}>• {s}</li>)}</ul></Card>
          </div>
          {d.sub && (
            <Card className="card-pad"><h3 className="mb-3 font-semibold text-white">Squad attributes</h3>
              <div className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
                {[['Top order', d.sub.topOrder], ['Middle order', d.sub.middleOrder], ['Finishing', d.sub.finishing], ['Pace quality', d.sub.paceQuality], ['Spin quality', d.sub.spinQuality], ['Bowling depth', d.sub.bowlingDepth], ['Best XI strength', d.sub.xiStrength], ['Verified-stat players', `${d.dataCompleteness.verifiedStatsPlayers}/${d.dataCompleteness.totalPlayers}`]].map(([k, v]) => <div key={k} className="rounded-xl bg-white/[0.03] p-3"><div className="text-xs text-slate-500">{k}</div><div className="text-lg font-bold">{typeof v === 'number' ? v.toFixed(1) : v}</div></div>)}
              </div>
              <div className="mt-4 grid gap-2 text-sm sm:grid-cols-4">
                <div>Total spent: <b>{formatCr(t.spent)}</b></div><div>Remaining: <b>{formatCr(t.purse)}</b></div>
                <div>Most expensive: <b>{t.mostExpensive?.fullName}</b></div><div>Best value: <b>{t.bestValue?.fullName}</b></div>
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
