import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Bot, GitCompare, User } from 'lucide-react';
import { useApi } from '../hooks/useApi.js';
import { PageHeader, Loading, ErrorState, Modal, Select } from '../components/ui.jsx';
import TeamBadge from '../components/TeamBadge.jsx';
import SquadView, { squadSummary } from '../components/SquadView.jsx';
import { formatCr } from '../utils/format.js';

function Compare({ teams }) {
  const [a, setA] = useState(teams[0].auctionTeamId); const [b, setB] = useState(teams[1].auctionTeamId);
  const A = teams.find((t) => t.auctionTeamId === Number(a)); const B = teams.find((t) => t.auctionTeamId === Number(b));
  const row = (t) => { const s = squadSummary(t.squad); const top = [...t.squad].sort((x, y) => y.price - x.price)[0];
    return [['Players', t.playerCount], ['Spent', formatCr(t.spent)], ['Remaining purse', formatCr(t.purse)], ['Avg game rating', s.avgRating.toFixed(1)], ['Batters', s.roles.BATTER], ['Bowlers', s.roles.BOWLER], ['All-rounders', s.roles.ALL_ROUNDER], ['Wicketkeepers', s.roles.WICKETKEEPER], ['Overseas', s.overseas], ['Squad rating', t.overall?.toFixed(1) ?? 'After auction'], ['Most expensive', top ? `${top.fullName} (${formatCr(top.price)})` : '—']]; };
  const ra = row(A); const rb = row(B);
  const opts = teams.map((t) => ({ value: t.auctionTeamId, label: t.team.name }));
  return (
    <div>
      <div className="mb-4 grid grid-cols-2 gap-3"><Select value={a} onChange={setA} options={opts} /><Select value={b} onChange={setB} options={opts} /></div>
      <table className="table-base"><thead><tr><th>Metric</th><th className="text-right">{A.team.shortName}</th><th className="text-right">{B.team.shortName}</th></tr></thead>
        <tbody>{ra.map(([k, v], i) => <tr key={k}><td className="text-slate-400">{k}</td><td className="text-right font-medium">{v}</td><td className="text-right font-medium">{rb[i][1]}</td></tr>)}</tbody></table>
    </div>
  );
}

export default function AllTeams() {
  const { id } = useParams();
  const { data, error, loading, reload } = useApi(`/auctions/${id}/squads`);
  const [sel, setSel] = useState(null);
  const [cmp, setCmp] = useState(false);
  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const teams = data.teams;
  const current = teams.find((t) => t.auctionTeamId === sel) || (teams.find((t) => t.isMine) || teams[0]);
  return (
    <div>
      <PageHeader eyebrow={data.auction.name} title="All teams" subtitle="Every franchise's squad, purse and composition." actions={<><button className="btn-ghost" onClick={reload}>Refresh</button><button className="btn-primary" onClick={() => setCmp(true)}><GitCompare size={16} /> Compare teams</button></>} />
      <div className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {teams.map((t) => (
          <button key={t.auctionTeamId} onClick={() => setSel(t.auctionTeamId)} className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition ${current.auctionTeamId === t.auctionTeamId ? 'border-gold-400/60 bg-gold-400/10' : 'border-white/[0.06] bg-white/[0.02] hover:border-white/15'}`}>
            <TeamBadge team={t.team} size={34} />
            <div className="min-w-0"><div className="flex items-center gap-1 text-xs font-semibold">{t.team.shortName}{t.isMine ? <span className="rounded bg-gold-400 px-1 text-[9px] text-ink-950">YOU</span> : t.owner ? <User size={11} className="text-sky-300" /> : <Bot size={11} className="text-slate-500" />}</div><div className="text-xs text-slate-400">{t.playerCount} · {formatCr(t.purse, { short: true })}</div></div>
          </button>
        ))}
      </div>
      <div className="mb-4 flex items-center gap-3">
        <TeamBadge team={current.team} size={48} />
        <div><div className="text-xl font-semibold text-white">{current.team.name}</div><div className="text-sm text-slate-400">{current.isMine ? 'Your franchise' : current.owner ? `Controlled by ${current.owner}` : `AI manager · ${current.team.personality?.label} – ${current.team.personality?.summary}`}</div></div>
      </div>
      <SquadView key={current.auctionTeamId} entry={current} squadSize={data.auction.squadSize} startingPurse={data.auction.startingPurse} />
      <Modal open={cmp} onClose={() => setCmp(false)} title="Team comparison" wide><Compare teams={teams} /></Modal>
    </div>
  );
}
