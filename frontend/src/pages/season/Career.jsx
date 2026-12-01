import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Coins, Crown, Dumbbell, Building2, Trophy, ArrowUpCircle } from 'lucide-react';
import { useApi } from '../../hooks/useApi.js';
import { api, errMsg } from '../../services/api.js';
import { Card, PageHeader, Loading, ErrorState, Stat, Spinner, EmptyState } from '../../components/ui.jsx';
import { fmtDate } from '../../utils/format.js';

const ICON = { training: Dumbbell, stadium: Building2 };
const FINISH = { CHAMPION: 'Champions 🏆', RUNNER_UP: 'Runner-up', QUALIFIER2: 'Lost Qualifier 2', ELIMINATOR: 'Lost Eliminator', LEAGUE: 'League stage' };

export default function Career() {
  const { data, error, loading, reload, setData } = useApi('/seasons/career');
  const [busy, setBusy] = useState(null); const [msg, setMsg] = useState(null);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const c = data.career;
  const upgrade = async (kind) => {
    setBusy(kind); setMsg(null);
    try { const r = await api.post('/seasons/career/upgrade', { kind }); setData({ career: r.data.career }); setMsg('Upgrade complete!'); } catch (e) { setMsg(errMsg(e)); } finally { setBusy(null); }
  };
  const pct = c.nextLevelXp ? Math.min(100, ((c.xp - c.levelFloorXp) / (c.nextLevelXp - c.levelFloorXp)) * 100) : 100;
  return (
    <div>
      <PageHeader eyebrow="Manager career" title={c.title} subtitle="Coins come from wins, sponsors, home crowds, playoff runs and awards. Spend them on facilities that carry over to every season." />
      <Card className="mb-6 p-5">
        <div className="flex items-center gap-3"><Crown className="text-gold-300" /><div className="flex-1"><div className="flex justify-between text-sm"><span className="font-semibold text-white">Level {c.level}</span><span className="text-slate-400">{c.xp} XP{c.nextLevelXp ? ` / ${c.nextLevelXp}` : ' (max)'}</span></div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/[0.06]"><div className="h-full rounded-full bg-gradient-to-r from-gold-400 to-gold-300" style={{ width: `${pct}%` }} /></div></div></div>
      </Card>
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-6">
        <Stat label="Coins" value={<span className="flex items-center gap-1"><Coins size={16} className="text-gold-300" />{c.coins.toLocaleString('en-IN')}</span>} />
        <Stat label="Reputation" value={c.reputation} />
        <Stat label="Matches" value={c.matches} sub={c.matches ? `${Math.round((c.wins / c.matches) * 100)}% won` : ''} />
        <Stat label="Seasons" value={c.seasons} />
        <Stat label="Playoffs" value={c.playoffs} />
        <Stat label="Titles" value={c.titles} accent="text-gold-300" />
      </div>
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-400">Facilities</h2>
      <div className="mb-8 grid gap-4 md:grid-cols-2">
        {Object.entries(c.upgrades).map(([k, u]) => {
          const I = ICON[k];
          return (
            <Card key={k} className="p-5">
              <div className="flex items-center gap-3"><I className="text-gold-300" /><div className="flex-1"><div className="font-semibold text-white">{u.label}</div><div className="text-xs text-slate-400">{u.effect}</div></div><div className="h-display text-2xl font-bold text-white">{u.level}<span className="text-sm text-slate-500">/{u.max}</span></div></div>
              <div className="mt-3 flex gap-1">{Array.from({ length: u.max }, (_, i) => <div key={i} className={`h-1.5 flex-1 rounded-full ${i < u.level ? 'bg-gold-400' : 'bg-white/[0.08]'}`} />)}</div>
              {u.cost != null ? (
                <button className="btn-primary mt-4" disabled={!!busy || c.coins < u.cost || c.level < u.minManagerLevel} onClick={() => upgrade(k)}>
                  {busy === k ? <Spinner /> : <ArrowUpCircle size={16} />} Upgrade – {u.cost} coins{c.level < u.minManagerLevel ? ` (needs Lv ${u.minManagerLevel})` : ''}
                </button>
              ) : <div className="mt-4 text-sm text-gold-300">Maxed out</div>}
            </Card>
          );
        })}
      </div>
      {msg && <div className="mb-4 text-sm text-slate-300">{msg}</div>}
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-400">Season history</h2>
      {c.history.length ? (
        <div className="space-y-2">{c.history.map((h, i) => (
          <Link key={i} to={`/season/${h.seasonId}`} className="card flex items-center gap-4 p-3 text-sm hover:border-white/20">
            {h.champion ? <Trophy className="text-gold-300" size={18} /> : <span className="w-[18px]" />}
            <span className="font-semibold text-white">{h.team}</span><span className="text-slate-400">League #{h.position}</span><span className="text-slate-300">{FINISH[h.finish]}</span>
            <span className="ml-auto text-gold-300">+{h.coins} coins</span><span className="text-xs text-slate-500">{fmtDate(h.date)}</span>
          </Link>
        ))}</div>
      ) : <EmptyState title="No completed seasons yet" text="Finish an auction, start a season and play it through to the final." />}
    </div>
  );
}
