import { Link } from 'react-router-dom';
import { Users, Database, Settings } from 'lucide-react';
import { useApi } from '../../hooks/useApi.js';
import { Card, PageHeader, Loading, ErrorState, Stat } from '../../components/ui.jsx';
import { HBars } from '../../components/Charts.jsx';
import { fmtDate, teamAccent } from '../../utils/format.js';

export default function AdminDashboard() {
  const { data, error, loading, reload } = useApi('/admin/dashboard');
  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const s = data.stats;
  return (
    <div>
      <PageHeader eyebrow="Admin" title="Admin dashboard" actions={<><Link to="/admin/players" className="btn-ghost"><Database size={16} /> Players</Link><Link to="/admin/settings" className="btn-primary"><Settings size={16} /> Settings</Link></>} />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Users" value={s.users} /><Stat label="Players" value={s.players} /><Stat label="Auction sessions" value={s.auctions} /><Stat label="Completed" value={s.completed} accent="text-gold-300" /><Stat label="In progress" value={s.inProgress} />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="card-pad"><h3 className="mb-4 font-semibold text-white">Most selected franchises</h3>
          {data.mostSelected.length ? <HBars data={data.mostSelected.map((m) => ({ label: m.code, value: m.count, color: teamAccent(m.team) }))} /> : <div className="text-sm text-slate-500">No auctions yet.</div>}</Card>
        <Card className="card-pad"><h3 className="mb-3 flex items-center gap-2 font-semibold text-white"><Users size={16} /> Recent auctions</h3>
          {data.recentAuctions.map((a) => <div key={a.id} className="flex justify-between border-b border-white/[0.04] py-2 text-sm"><span className="truncate"><b>{a.user}</b> · {a.name}</span><span className="shrink-0 text-xs text-slate-400">{a.status} · {fmtDate(a.createdAt)}</span></div>)}</Card>
      </div>
    </div>
  );
}
