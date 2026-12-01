import { useEffect, useRef, useState } from 'react';
import { ArrowUp, ArrowDown, Save, Download, Upload, Plus, Trash2 } from 'lucide-react';
import { useApi } from '../../hooks/useApi.js';
import { api, errMsg } from '../../services/api.js';
import { Card, PageHeader, Loading, ErrorState, Tabs, Alert, Spinner } from '../../components/ui.jsx';
import TeamBadge from '../../components/TeamBadge.jsx';
import { CATEGORY_LABEL, fmtDate } from '../../utils/format.js';

const NUMS = [['startingPurse', 'Starting purse (lakhs, 7500 = ₹75 Cr)'], ['squadSize', 'Squad size'], ['overseasLimit', 'Overseas limit'], ['minIndian', 'Minimum Indian players'], ['minBatters', 'Min batters'], ['minBowlers', 'Min bowlers'], ['minAllRounders', 'Min all-rounders'], ['minWicketkeepers', 'Min wicketkeepers'], ['countdownSeconds', 'Countdown (seconds)']];
const WEIGHTS = [['batting', 'Batting'], ['bowling', 'Bowling'], ['allRounder', 'All-rounders'], ['wicketkeeping', 'Wicketkeeping'], ['form', 'Recent form'], ['balance', 'Squad balance'], ['bench', 'Bench']];

function Rules() {
  const { data, error, loading, reload } = useApi('/admin/config');
  const [c, setC] = useState(null); const [msg, setMsg] = useState(null); const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setC(data.config); }, [data]);
  if (loading || !c) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;
  const wsum = WEIGHTS.reduce((s, [k]) => s + Number(c.scoringWeights[k] || 0), 0);
  const moveCat = (i, d) => { const o = [...c.categoryOrder]; const j = i + d; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; setC({ ...c, categoryOrder: o }); };
  const save = async () => {
    setBusy(true); setMsg(null);
    try { const r = await api.put('/admin/config', { ...Object.fromEntries(NUMS.map(([k]) => [k, Number(c[k])])), defaultDifficulty: c.defaultDifficulty, bidIncrements: c.bidIncrements, scoringWeights: c.scoringWeights, categoryOrder: c.categoryOrder }); setC(r.data.config); setMsg({ type: 'success', text: r.data.note }); } catch (e) { setMsg({ type: 'error', text: errMsg(e) }); } finally { setBusy(false); }
  };
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card className="card-pad"><h3 className="mb-4 font-semibold text-white">Squad & purse rules</h3>
        <div className="grid gap-3 sm:grid-cols-2">{NUMS.map(([k, l]) => <div key={k}><label className="label">{l}</label><input type="number" className="input" value={c[k]} onChange={(e) => setC({ ...c, [k]: e.target.value })} /></div>)}
          <div><label className="label">Default AI difficulty</label><select className="input" value={c.defaultDifficulty} onChange={(e) => setC({ ...c, defaultDifficulty: e.target.value })}>{['EASY', 'MEDIUM', 'HARD'].map((d) => <option key={d}>{d}</option>)}</select></div></div></Card>
      <Card className="card-pad"><h3 className="mb-4 font-semibold text-white">Bid increments (lakhs)</h3>
        {c.bidIncrements.map((t, i) => (
          <div key={i} className="mb-2 flex items-end gap-2">
            <div className="flex-1"><label className="label">Below price {i === c.bidIncrements.length - 1 && '(blank = no limit)'}</label><input type="number" className="input" value={t.upTo ?? ''} onChange={(e) => { const b = [...c.bidIncrements]; b[i] = { ...t, upTo: e.target.value === '' ? null : Number(e.target.value) }; setC({ ...c, bidIncrements: b }); }} /></div>
            <div className="flex-1"><label className="label">Step</label><input type="number" className="input" value={t.step} onChange={(e) => { const b = [...c.bidIncrements]; b[i] = { ...t, step: Number(e.target.value) }; setC({ ...c, bidIncrements: b }); }} /></div>
            <button className="btn-ghost px-3" disabled={c.bidIncrements.length <= 1} onClick={() => setC({ ...c, bidIncrements: c.bidIncrements.filter((_, j) => j !== i) })} aria-label="Remove tier"><Trash2 size={14} /></button>
          </div>))}
        <button className="btn-ghost mt-1 text-xs" onClick={() => setC({ ...c, bidIncrements: [...c.bidIncrements.slice(0, -1), { upTo: 0, step: 25 }, c.bidIncrements[c.bidIncrements.length - 1]] })}><Plus size={14} /> Add tier</button></Card>
      <Card className="card-pad"><h3 className="mb-1 font-semibold text-white">Squad scoring weights</h3><p className={`mb-4 text-xs ${wsum === 100 ? 'text-slate-500' : 'text-red-300'}`}>Total: {wsum}% (must be 100)</p>
        <div className="grid gap-3 sm:grid-cols-2">{WEIGHTS.map(([k, l]) => <div key={k}><label className="label">{l} %</label><input type="number" className="input" value={c.scoringWeights[k]} onChange={(e) => setC({ ...c, scoringWeights: { ...c.scoringWeights, [k]: Number(e.target.value) } })} /></div>)}</div></Card>
      <Card className="card-pad"><h3 className="mb-1 font-semibold text-white">Auction order (by category)</h3><p className="mb-3 text-xs text-slate-500">Within each category players follow their individual auction order (editable per player).</p>
        {c.categoryOrder.map((cat, i) => <div key={cat} className="mb-1.5 flex items-center gap-2 rounded-lg bg-white/[0.03] px-3 py-2 text-sm"><span className="w-5 text-slate-500">{i + 1}</span><span className="flex-1">{CATEGORY_LABEL[cat]}</span><button onClick={() => moveCat(i, -1)} className="rounded p-1 hover:bg-white/10" aria-label="Up"><ArrowUp size={14} /></button><button onClick={() => moveCat(i, 1)} className="rounded p-1 hover:bg-white/10" aria-label="Down"><ArrowDown size={14} /></button></div>)}</Card>
      <div className="lg:col-span-2">{msg && <div className="mb-3"><Alert type={msg.type}>{msg.text}</Alert></div>}<button className="btn-primary" onClick={save} disabled={busy}>{busy ? <Spinner /> : <Save size={16} />} Save settings</button></div>
    </div>
  );
}

function Teams() {
  const { data, error, loading, reload } = useApi('/admin/teams');
  const [edit, setEdit] = useState({}); const [msg, setMsg] = useState(null);
  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const save = async (t) => { try { await api.put(`/admin/teams/${t.id}`, edit[t.id]); setMsg({ type: 'success', text: `${t.shortName} updated.` }); setEdit({ ...edit, [t.id]: undefined }); reload(); } catch (e) { setMsg({ type: 'error', text: errMsg(e) }); } };
  return (
    <div>
      {msg && <div className="mb-3"><Alert type={msg.type}>{msg.text}</Alert></div>}
      <p className="mb-4 text-xs text-slate-500">Official franchise logos are trademarks and are not bundled. Only set a logo URL for an image you are licensed to use; otherwise a monogram badge is shown.</p>
      <div className="grid gap-4 md:grid-cols-2">{data.teams.map((t) => { const e = { ...t, ...(edit[t.id] || {}) }; const set = (k, v) => setEdit({ ...edit, [t.id]: { ...(edit[t.id] || {}), [k]: v } }); return (
        <Card key={t.id} className="card-pad">
          <div className="mb-3 flex items-center gap-3"><TeamBadge team={e} size={44} /><div className="font-semibold">{t.code}</div></div>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="sm:col-span-2"><label className="label">Name</label><input className="input" value={e.name} onChange={(x) => set('name', x.target.value)} /></div>
            <div><label className="label">Short name</label><input className="input" value={e.shortName} onChange={(x) => set('shortName', x.target.value)} /></div>
            <div><label className="label">Home ground</label><input className="input" value={e.homeGround || ''} onChange={(x) => set('homeGround', x.target.value)} /></div>
            <div><label className="label">Primary colour</label><input type="color" className="h-10 w-full rounded-lg bg-transparent" value={e.primaryColor} onChange={(x) => set('primaryColor', x.target.value.toUpperCase())} /></div>
            <div><label className="label">Secondary colour</label><input type="color" className="h-10 w-full rounded-lg bg-transparent" value={e.secondaryColor} onChange={(x) => set('secondaryColor', x.target.value.toUpperCase())} /></div>
            <div className="sm:col-span-2"><label className="label">Logo URL (optional)</label><input className="input" value={e.logoUrl || ''} onChange={(x) => set('logoUrl', x.target.value)} placeholder="https://…" /></div>
            <div className="sm:col-span-2"><label className="label">Description</label><textarea className="input" rows={2} value={e.description} onChange={(x) => set('description', x.target.value)} /></div>
          </div>
          <button className="btn-primary mt-3" disabled={!edit[t.id]} onClick={() => save(t)}><Save size={14} /> Save</button>
        </Card>); })}</div>
    </div>
  );
}

function DataMgmt() {
  const logs = useApi('/admin/logs');
  const fileRef = useRef(); const [msg, setMsg] = useState(null); const [busy, setBusy] = useState(false);
  const backup = async () => { const r = await api.get('/admin/backup', { responseType: 'blob' }); const url = URL.createObjectURL(r.data); const a = document.createElement('a'); a.href = url; a.download = `ipl-auction-backup-${Date.now()}.db`; a.click(); URL.revokeObjectURL(url); };
  const exp = async (format) => { const r = await api.get(`/admin/players/export?format=${format}`, { responseType: 'blob' }); const url = URL.createObjectURL(r.data); const a = document.createElement('a'); a.href = url; a.download = `players.${format}`; a.click(); URL.revokeObjectURL(url); };
  const restore = async (file) => {
    if (!window.confirm('Restore this backup? The current database will be replaced (a safety copy is kept on the server).')) { fileRef.current.value = ''; return; }
    setBusy(true); const fd = new FormData(); fd.append('file', file);
    try { const r = await api.post('/admin/restore', fd); setMsg({ type: 'success', text: `${r.data.message} Safety copy: ${r.data.safetyCopy}` }); } catch (e) { setMsg({ type: 'error', text: errMsg(e) }); } finally { setBusy(false); fileRef.current.value = ''; }
  };
  return (
    <div className="space-y-5">
      {msg && <Alert type={msg.type}>{msg.text}</Alert>}
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="card-pad"><h3 className="font-semibold text-white">Backup database</h3><p className="mb-3 mt-1 text-xs text-slate-400">Download a consistent snapshot of the SQLite database.</p><button className="btn-primary" onClick={backup}><Download size={16} /> Download backup</button></Card>
        <Card className="card-pad"><h3 className="font-semibold text-white">Restore database</h3><p className="mb-3 mt-1 text-xs text-slate-400">Upload a .db backup. Live auctions are stopped first.</p><input ref={fileRef} type="file" accept=".db,.sqlite" className="hidden" onChange={(e) => e.target.files[0] && restore(e.target.files[0])} /><button className="btn-ghost" disabled={busy} onClick={() => fileRef.current.click()}>{busy ? <Spinner /> : <Upload size={16} />} Upload backup</button></Card>
        <Card className="card-pad"><h3 className="font-semibold text-white">Export players</h3><p className="mb-3 mt-1 text-xs text-slate-400">Full player database incl. stats and ratings.</p><div className="flex gap-2"><button className="btn-ghost" onClick={() => exp('csv')}>CSV</button><button className="btn-ghost" onClick={() => exp('json')}>JSON</button></div></Card>
      </div>
      <Card className="p-4"><h3 className="mb-3 font-semibold text-white">Auction logs (latest 300)</h3>
        {logs.loading ? <Loading /> : logs.error ? <ErrorState message={logs.error} /> : <div className="max-h-[480px] space-y-1 overflow-y-auto">{logs.data.logs.map((l) => <div key={l.id} className="flex gap-3 text-xs"><span className="w-32 shrink-0 text-slate-500">{fmtDate(l.createdAt)}</span><span className="w-24 shrink-0 truncate text-slate-400">{l.user}#{l.auctionId}</span><span className="w-16 shrink-0 font-semibold text-slate-400">{l.type}</span><span className="text-slate-300">{l.message}</span></div>)}</div>}
      </Card>
    </div>
  );
}

export default function AdminSettings() {
  const [tab, setTab] = useState('rules');
  return (
    <div>
      <PageHeader eyebrow="Admin" title="Auction settings" subtitle="Configuration applies to auctions created after saving." />
      <div className="mb-5"><Tabs value={tab} onChange={setTab} tabs={[{ value: 'rules', label: 'Auction rules' }, { value: 'teams', label: 'Franchises' }, { value: 'data', label: 'Data management' }]} /></div>
      {tab === 'rules' ? <Rules /> : tab === 'teams' ? <Teams /> : <DataMgmt />}
    </div>
  );
}
