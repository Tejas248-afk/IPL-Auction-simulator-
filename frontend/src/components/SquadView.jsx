import { useMemo, useState } from 'react';
import { Donut } from './Charts.jsx';
import PlayerCard from './PlayerCard.jsx';
import { Stat, Select, EmptyState } from './ui.jsx';
import { formatCr } from '../utils/format.js';

export const ROLE_COLORS = { BATTER: '#38bdf8', BOWLER: '#34d399', ALL_ROUNDER: '#a78bfa', WICKETKEEPER: '#fbbf24' };

export function squadSummary(squad) {
  const c = { BATTER: 0, BOWLER: 0, ALL_ROUNDER: 0, WICKETKEEPER: 0 };
  squad.forEach((p) => { c[p.role] += 1; });
  return { roles: c, overseas: squad.filter((p) => p.isOverseas).length, indian: squad.filter((p) => !p.isOverseas).length, avgRating: squad.length ? squad.reduce((s, p) => s + p.overallRating, 0) / squad.length : 0 };
}

export default function SquadView({ entry, squadSize = 20, startingPurse = 7500 }) {
  const [f, setF] = useState({ role: '', nat: '', price: '', rating: '', sort: 'price' });
  const sum = squadSummary(entry.squad);
  const list = useMemo(() => {
    let l = [...entry.squad];
    if (f.role) l = l.filter((p) => p.role === f.role);
    if (f.nat) l = l.filter((p) => (f.nat === 'OS' ? p.isOverseas : !p.isOverseas));
    if (f.price) { const [lo, hi] = f.price.split('-').map(Number); l = l.filter((p) => p.price >= lo && p.price < hi); }
    if (f.rating) l = l.filter((p) => p.overallRating >= Number(f.rating));
    l.sort((a, b) => (f.sort === 'rating' ? b.overallRating - a.overallRating : f.sort === 'name' ? a.fullName.localeCompare(b.fullName) : b.price - a.price));
    return l;
  }, [entry.squad, f]);
  return (
    <div>
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-8">
        <Stat label="Players" value={`${entry.playerCount}/${squadSize}`} />
        <Stat label="Remaining purse" value={formatCr(entry.purse)} accent="text-gold-300" />
        <Stat label="Total spent" value={formatCr(entry.spent)} sub={`${Math.round((entry.spent / startingPurse) * 100)}% of purse`} />
        <Stat label="Indian" value={sum.indian} />
        <Stat label="Overseas" value={sum.overseas} />
        <Stat label="Batters" value={sum.roles.BATTER} />
        <Stat label="Bowlers" value={sum.roles.BOWLER} />
        <Stat label="AR · WK" value={`${sum.roles.ALL_ROUNDER} · ${sum.roles.WICKETKEEPER}`} />
      </div>
      {entry.squad.length > 0 && (
        <div className="mb-5 grid gap-4 md:grid-cols-2">
          <div className="card card-pad"><div className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">Role composition</div>
            <Donut center={entry.squad.length} data={Object.entries(sum.roles).map(([k, v]) => ({ label: { BATTER: 'Batters', BOWLER: 'Bowlers', ALL_ROUNDER: 'All-rounders', WICKETKEEPER: 'Wicketkeepers' }[k], value: v, color: ROLE_COLORS[k] }))} /></div>
          <div className="card card-pad"><div className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">Indian / overseas · spend by role</div>
            <Donut center={`${sum.overseas} OS`} data={[{ label: 'Indian', value: sum.indian, color: '#60a5fa' }, { label: 'Overseas', value: sum.overseas, color: '#f472b6' }]} />
            <div className="mt-3 grid grid-cols-4 gap-2 text-center text-[11px]">
              {Object.keys(sum.roles).map((r) => <div key={r} className="rounded-lg bg-white/[0.03] py-1.5"><div style={{ color: ROLE_COLORS[r] }}>{r === 'ALL_ROUNDER' ? 'AR' : r === 'WICKETKEEPER' ? 'WK' : r === 'BATTER' ? 'BAT' : 'BOWL'}</div><div className="font-semibold text-slate-200">{formatCr(entry.squad.filter((p) => p.role === r).reduce((s, p) => s + p.price, 0), { short: true })}</div></div>)}
            </div>
          </div>
        </div>
      )}
      <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-5">
        <Select value={f.role} onChange={(v) => setF({ ...f, role: v })} options={[{ value: '', label: 'All roles' }, { value: 'BATTER', label: 'Batters' }, { value: 'BOWLER', label: 'Bowlers' }, { value: 'ALL_ROUNDER', label: 'All-rounders' }, { value: 'WICKETKEEPER', label: 'Wicketkeepers' }]} />
        <Select value={f.nat} onChange={(v) => setF({ ...f, nat: v })} options={[{ value: '', label: 'All nationalities' }, { value: 'IN', label: 'Indian' }, { value: 'OS', label: 'Overseas' }]} />
        <Select value={f.price} onChange={(v) => setF({ ...f, price: v })} options={[{ value: '', label: 'Any price' }, { value: '0-100', label: 'Under ₹1 Cr' }, { value: '100-500', label: '₹1–5 Cr' }, { value: '500-1000', label: '₹5–10 Cr' }, { value: '1000-100000', label: '₹10 Cr+' }]} />
        <Select value={f.rating} onChange={(v) => setF({ ...f, rating: v })} options={[{ value: '', label: 'Any rating' }, { value: '85', label: 'Rating 85+' }, { value: '75', label: 'Rating 75+' }, { value: '65', label: 'Rating 65+' }]} />
        <Select value={f.sort} onChange={(v) => setF({ ...f, sort: v })} options={[{ value: 'price', label: 'Sort: price' }, { value: 'rating', label: 'Sort: rating' }, { value: 'name', label: 'Sort: name' }]} />
      </div>
      {list.length ? <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">{list.map((p) => <PlayerCard key={p.id} player={p} price={p.price} to={`/players/${p.id}`} badge={p.acquiredVia === 'SUPPLEMENTARY' ? <span className="chip px-1.5 py-0 text-[9px]">Supp.</span> : null} />)}</div>
        : <EmptyState title={entry.squad.length ? 'No players match these filters' : 'No players bought yet'} />}
    </div>
  );
}
