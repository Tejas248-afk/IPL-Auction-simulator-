import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plane, Search, GitCompare, X } from 'lucide-react';
import { useApi } from '../hooks/useApi.js';
import { PageHeader, Loading, ErrorState, Select, Modal, EmptyState } from '../components/ui.jsx';
import PlayerAvatar from '../components/PlayerAvatar.jsx';
import { formatCr, ROLE_LABEL, CATEGORY_LABEL, ratingColor, stat } from '../utils/format.js';

export function PlayerCompare({ players }) {
  const rows = [['Country', (p) => p.country], ['Role', (p) => ROLE_LABEL[p.role]], ['Base price', (p) => formatCr(p.basePrice)], ['Game rating', (p) => p.overallRating], ['Batting rating', (p) => p.battingRating], ['Bowling rating', (p) => p.bowlingRating], ['Keeping rating', (p) => p.keepingRating || '—'], ['Form rating', (p) => p.formRating ?? 'N/A'],
    ['IPL matches', (p) => stat(p.iplMatches)], ['IPL runs', (p) => stat(p.iplRuns)], ['Strike rate', (p) => stat(p.iplStrikeRate, 2)], ['IPL wickets', (p) => stat(p.iplWickets)], ['Economy', (p) => stat(p.iplEconomy, 2)], ['Stats verified', (p) => (p.statsVerified ? 'Yes' : 'No')]];
  return (
    <table className="table-base"><thead><tr><th />{players.map((p) => <th key={p.id} className="text-right normal-case">{p.fullName}</th>)}</tr></thead>
      <tbody>{rows.map(([k, f]) => <tr key={k}><td className="text-slate-400">{k}</td>{players.map((p) => <td key={p.id} className="text-right font-medium">{f(p)}</td>)}</tr>)}</tbody></table>
  );
}

export default function Players() {
  const [q, setQ] = useState(''); const [role, setRole] = useState(''); const [category, setCategory] = useState(''); const [nat, setNat] = useState(''); const [sort, setSort] = useState('rating');
  const [cmp, setCmp] = useState([]); const [open, setOpen] = useState(false);
  const params = new URLSearchParams({ sort, ...(role && { role }), ...(category && { category }), ...(nat && { overseas: nat === 'OS' ? 'true' : 'false' }) });
  const { data, error, loading, reload } = useApi(`/players?${params}`);
  const list = useMemo(() => (data?.players || []).filter((p) => !q || p.fullName.toLowerCase().includes(q.toLowerCase())), [data, q]);
  const toggle = (p) => setCmp((c) => (c.some((x) => x.id === p.id) ? c.filter((x) => x.id !== p.id) : c.length >= 3 ? c : [...c, p]));
  return (
    <div>
      <PageHeader eyebrow="Database" title="Player database" subtitle="Real cricketers with IPL career statistics (2008–2026) computed from Cricsheet ball-by-ball data. Game ratings are editorial estimates used by the game engine."
        actions={cmp.length > 0 && <button className="btn-primary" onClick={() => setOpen(true)} disabled={cmp.length < 2}><GitCompare size={16} /> Compare ({cmp.length})</button>} />
      <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-5">
        <div className="relative col-span-2 md:col-span-1"><Search size={15} className="absolute left-3 top-3 text-slate-500" /><input className="input pl-9" placeholder="Search players" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Select value={role} onChange={setRole} options={[{ value: '', label: 'All roles' }, ...Object.entries(ROLE_LABEL).map(([v, l]) => ({ value: v, label: l }))]} />
        <Select value={category} onChange={setCategory} options={[{ value: '', label: 'All categories' }, ...Object.entries(CATEGORY_LABEL).map(([v, l]) => ({ value: v, label: l }))]} />
        <Select value={nat} onChange={setNat} options={[{ value: '', label: 'All nationalities' }, { value: 'IN', label: 'Indian' }, { value: 'OS', label: 'Overseas' }]} />
        <Select value={sort} onChange={setSort} options={[{ value: 'rating', label: 'Sort: rating' }, { value: 'price', label: 'Sort: base price' }, { value: 'name', label: 'Sort: name' }, { value: 'order', label: 'Sort: auction order' }]} />
      </div>
      {cmp.length > 0 && <div className="mb-4 flex flex-wrap gap-2">{cmp.map((p) => <button key={p.id} onClick={() => toggle(p)} className="chip border-gold-400/40 text-gold-200">{p.fullName} <X size={11} /></button>)}<span className="text-xs text-slate-500">Select up to 3 players to compare.</span></div>}
      {loading ? <Loading /> : error ? <ErrorState message={error} onRetry={reload} /> : !list.length ? <EmptyState title="No players found" /> : (
        <div className="card overflow-x-auto">
          <table className="table-base">
            <thead><tr><th className="w-8" /><th>Player</th><th>Role</th><th>Category</th><th className="text-right">Base</th><th className="text-right">Rating</th><th className="hidden text-right md:table-cell">BAT/BOWL</th><th className="hidden text-right md:table-cell">IPL M</th><th className="hidden text-right md:table-cell">Runs</th><th className="hidden text-right md:table-cell">Wkts</th></tr></thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.id} className="hover:bg-white/[0.02]">
                  <td><input type="checkbox" checked={cmp.some((x) => x.id === p.id)} onChange={() => toggle(p)} className="accent-[#e8c25a]" aria-label={`Compare ${p.fullName}`} /></td>
                  <td><Link to={`/players/${p.id}`} className="flex items-center gap-3"><PlayerAvatar player={p} size={32} /><div><div className="flex items-center gap-1 font-medium text-slate-100 hover:text-gold-200">{p.fullName}{p.isOverseas && <Plane size={11} className="text-sky-300" />}</div><div className="text-xs text-slate-500">{p.country}{p.isUncapped ? ' · Uncapped' : ''}</div></div></Link></td>
                  <td className="text-slate-300">{ROLE_LABEL[p.role]}</td>
                  <td className="text-slate-400">{CATEGORY_LABEL[p.category]}</td>
                  <td className="text-right tabular-nums">{formatCr(p.basePrice)}</td>
                  <td className={`text-right font-bold tabular-nums ${ratingColor(p.overallRating)}`}>{p.overallRating}</td>
                  <td className="hidden text-right tabular-nums text-slate-400 md:table-cell">{p.battingRating}/{p.bowlingRating}</td>
                  <td className="hidden text-right tabular-nums text-slate-300 md:table-cell">{p.iplMatches ?? '—'}</td><td className="hidden text-right tabular-nums text-slate-300 md:table-cell">{p.iplRuns ?? '—'}</td><td className="hidden text-right tabular-nums text-slate-300 md:table-cell">{p.iplWickets ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="Player comparison" wide><PlayerCompare players={cmp} /></Modal>
    </div>
  );
}
