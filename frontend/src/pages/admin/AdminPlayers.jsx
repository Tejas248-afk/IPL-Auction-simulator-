import { useMemo, useRef, useState } from 'react';
import { Plus, Upload, Download, Pencil, Trash2, Search } from 'lucide-react';
import { useApi } from '../../hooks/useApi.js';
import { api, errMsg } from '../../services/api.js';
import { Card, PageHeader, Loading, ErrorState, Modal, Alert, Spinner } from '../../components/ui.jsx';
import { formatCr, ROLE_LABEL, CATEGORY_LABEL } from '../../utils/format.js';

const FIELDS = [
  { section: 'Profile' },
  { k: 'fullName', l: 'Full name', req: true }, { k: 'country', l: 'Country', req: true }, { k: 'nationality', l: 'Nationality' }, { k: 'dateOfBirth', l: 'Date of birth (verified only)', ph: 'YYYY-MM-DD' },
  { k: 'role', l: 'Role', opts: Object.keys(ROLE_LABEL) }, { k: 'category', l: 'Auction category', opts: Object.keys(CATEGORY_LABEL) },
  { k: 'battingStyle', l: 'Batting style' }, { k: 'bowlingStyle', l: 'Bowling style' }, { k: 'bowlingType', l: 'Bowling type', opts: ['PACE', 'SPIN', 'NONE'] }, { k: 'battingPosition', l: 'Batting position', opts: ['TOP', 'MIDDLE', 'FINISHER', 'LOWER'] },
  { k: 'isOverseas', l: 'Overseas', bool: true }, { k: 'isUncapped', l: 'Uncapped', bool: true }, { k: 'basePrice', l: 'Base price (lakhs)', num: true }, { k: 'auctionOrder', l: 'Auction order', num: true }, { k: 'imageUrl', l: 'Image URL' },
  { section: 'Verified IPL statistics (leave blank if not verified)' },
  { k: 'iplMatches', l: 'Matches', num: true }, { k: 'iplRuns', l: 'Runs', num: true }, { k: 'iplBattingAverage', l: 'Batting avg', num: true }, { k: 'iplStrikeRate', l: 'Strike rate', num: true }, { k: 'iplHighestScore', l: 'Highest score' }, { k: 'iplHundreds', l: '100s', num: true }, { k: 'iplFifties', l: '50s', num: true },
  { k: 'iplWickets', l: 'Wickets', num: true }, { k: 'iplBowlingAverage', l: 'Bowling avg', num: true }, { k: 'iplEconomy', l: 'Economy', num: true }, { k: 'iplBestBowling', l: 'Best bowling' }, { k: 'iplCatches', l: 'Catches', num: true }, { k: 'iplStumpings', l: 'Stumpings', num: true },
  { k: 'recentForm', l: 'Recent form (text)' }, { k: 'statsSource', l: 'Statistics source' }, { k: 'statsReferenceSeason', l: 'Reference season' }, { k: 'statsLastUpdated', l: 'Last updated', ph: 'YYYY-MM-DD' }, { k: 'statsVerified', l: 'Statistics verified', bool: true },
  { section: 'Game ratings (0–100, editorial)' },
  { k: 'battingRating', l: 'Batting', num: true }, { k: 'bowlingRating', l: 'Bowling', num: true }, { k: 'keepingRating', l: 'Keeping', num: true }, { k: 'fieldingRating', l: 'Fielding', num: true }, { k: 'formRating', l: 'Form (blank = unknown)', num: true },
];

function PlayerForm({ initial, onSaved, onClose }) {
  const [f, setF] = useState(() => Object.fromEntries(FIELDS.filter((x) => x.k).map((x) => [x.k, initial?.[x.k] ?? (x.bool ? false : '')])));
  const [err, setErr] = useState(null); const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      const body = { ...f }; if (!initial) { if (!body.basePrice) delete body.basePrice; if (!body.category) delete body.category; }
      if (initial) await api.put(`/admin/players/${initial.id}`, body); else await api.post('/admin/players', body);
      onSaved();
    } catch (e2) { setErr(errMsg(e2)); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit}>
      <div className="grid gap-3 sm:grid-cols-3">
        {FIELDS.map((x, i) => x.section ? <div key={i} className="mt-2 text-xs font-semibold uppercase tracking-wider text-gold-300 sm:col-span-3">{x.section}</div> : (
          <div key={x.k}>
            <label className="label">{x.l}</label>
            {x.bool ? <input type="checkbox" checked={!!f[x.k]} onChange={(e) => setF({ ...f, [x.k]: e.target.checked })} className="h-5 w-5 accent-[#e8c25a]" />
              : x.opts ? <select className="input" value={f[x.k] || ''} onChange={(e) => setF({ ...f, [x.k]: e.target.value })}><option value="">{initial ? '—' : 'Auto'}</option>{x.opts.map((o) => <option key={o} value={o}>{o}</option>)}</select>
                : <input className="input" type={x.num ? 'number' : 'text'} step="any" placeholder={x.ph} required={x.req && !initial} value={f[x.k] ?? ''} onChange={(e) => setF({ ...f, [x.k]: e.target.value })} />}
          </div>))}
      </div>
      {err && <div className="mt-4"><Alert>{err}</Alert></div>}
      <div className="mt-5 flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy}>{busy && <Spinner />} Save player</button></div>
    </form>
  );
}

export default function AdminPlayers() {
  const { data, error, loading, reload } = useApi('/players?sort=order');
  const [q, setQ] = useState(''); const [editing, setEditing] = useState(null); const [msg, setMsg] = useState(null);
  const fileRef = useRef();
  const list = useMemo(() => (data?.players || []).filter((p) => !q || p.fullName.toLowerCase().includes(q.toLowerCase())), [data, q]);
  const del = async (p) => { if (!window.confirm(`Delete ${p.fullName}?`)) return; try { await api.delete(`/admin/players/${p.id}`); reload(); } catch (e) { setMsg({ type: 'error', text: errMsg(e) }); } };
  const upload = async (file) => {
    const fd = new FormData(); fd.append('file', file);
    try { const r = await api.post('/admin/players/import', fd); const rep = r.data.report; setMsg({ type: rep.failed.length ? 'info' : 'success', text: `Import finished: ${rep.created} created, ${rep.updated} updated, ${rep.failed.length} failed.${rep.failed.length ? ` First error – row ${rep.failed[0].row} (${rep.failed[0].name}): ${rep.failed[0].errors.join(', ')}` : ''}` }); reload(); } catch (e) { setMsg({ type: 'error', text: errMsg(e) }); }
    fileRef.current.value = '';
  };
  const download = async (format) => {
    const r = await api.get(`/admin/players/export?format=${format}`, { responseType: 'blob' });
    const url = URL.createObjectURL(r.data); const a = document.createElement('a'); a.href = url; a.download = `players.${format}`; a.click(); URL.revokeObjectURL(url);
  };
  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  return (
    <div>
      <PageHeader eyebrow="Admin" title="Player management" subtitle="Add, edit and delete players, update statistics, prices and images, or import a CSV/JSON dataset (rows are matched by fullName)."
        actions={<>
          <input ref={fileRef} type="file" accept=".csv,.json" className="hidden" onChange={(e) => e.target.files[0] && upload(e.target.files[0])} />
          <button className="btn-ghost" onClick={() => fileRef.current.click()}><Upload size={16} /> Import CSV/JSON</button>
          <button className="btn-ghost" onClick={() => download('csv')}><Download size={16} /> CSV</button>
          <button className="btn-ghost" onClick={() => download('json')}><Download size={16} /> JSON</button>
          <button className="btn-primary" onClick={() => setEditing('new')}><Plus size={16} /> Add player</button></>} />
      {msg && <div className="mb-4"><Alert type={msg.type}>{msg.text}</Alert></div>}
      <div className="relative mb-4 max-w-sm"><Search size={15} className="absolute left-3 top-3 text-slate-500" /><input className="input pl-9" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <Card className="overflow-x-auto">
        <table className="table-base"><thead><tr><th>Order</th><th>Name</th><th>Role</th><th>Category</th><th className="text-right">Base</th><th className="text-right">Rating</th><th>Stats</th><th /></tr></thead>
          <tbody>{list.map((p) => (
            <tr key={p.id}><td className="text-slate-500">{p.auctionOrder}</td><td className="font-medium">{p.fullName}<div className="text-xs text-slate-500">{p.country}</div></td><td>{ROLE_LABEL[p.role]}</td><td className="text-slate-400">{CATEGORY_LABEL[p.category]}</td><td className="text-right">{formatCr(p.basePrice)}</td><td className="text-right font-bold">{p.overallRating}</td>
              <td>{p.statsVerified ? <span className="chip text-emerald-300">Verified</span> : <span className="chip text-slate-500">—</span>}</td>
              <td className="whitespace-nowrap text-right"><button className="rounded p-1.5 hover:bg-white/10" onClick={() => setEditing(p)} aria-label="Edit"><Pencil size={14} /></button><button className="rounded p-1.5 text-red-300 hover:bg-red-500/10" onClick={() => del(p)} aria-label="Delete"><Trash2 size={14} /></button></td></tr>))}</tbody></table>
      </Card>
      <Card className="card-pad mt-5 text-xs text-slate-400">
        <div className="mb-1 font-semibold text-slate-200">CSV format</div>
        Header row with any of: fullName, country, role (BATTER/BOWLER/ALL_ROUNDER/WICKETKEEPER), battingStyle, bowlingStyle, bowlingType (PACE/SPIN/NONE), battingPosition (TOP/MIDDLE/FINISHER/LOWER), isOverseas, isUncapped, basePrice (lakhs) or basePriceCrore, category, iplMatches, iplRuns, iplBattingAverage, iplStrikeRate, iplHighestScore, iplHundreds, iplFifties, iplWickets, iplBowlingAverage, iplEconomy, iplBestBowling, iplCatches, iplStumpings, recentForm, statsSource, statsReferenceSeason, statsLastUpdated, statsVerified, battingRating, bowlingRating, keepingRating, fieldingRating, formRating, imageUrl. Export the current database to get a ready-made template.
      </Card>
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add player' : `Edit ${editing?.fullName}`} wide>
        {editing && <PlayerForm initial={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setMsg({ type: 'success', text: 'Player saved.' }); reload(); }} />}
      </Modal>
    </div>
  );
}
