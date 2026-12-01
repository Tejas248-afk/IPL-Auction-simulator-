import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowUp, ArrowDown, Save, RotateCcw, HeartPulse, TrendingUp, TrendingDown } from 'lucide-react';
import { useApi } from '../../hooks/useApi.js';
import { api, errMsg } from '../../services/api.js';
import { Card, PageHeader, Loading, ErrorState, Spinner } from '../../components/ui.jsx';
import TeamBadge from '../../components/TeamBadge.jsx';
import { ROLE_SHORT, formatCr } from '../../utils/format.js';

function FormBadge({ form }) {
  const pct = Math.round((form - 1) * 100);
  if (Math.abs(pct) < 2) return <span className="text-xs text-slate-500">steady</span>;
  return pct > 0 ? <span className="flex items-center gap-0.5 text-xs text-emerald-300"><TrendingUp size={12} />+{pct}%</span> : <span className="flex items-center gap-0.5 text-xs text-red-300"><TrendingDown size={12} />{pct}%</span>;
}

export default function SeasonSquad() {
  const { id } = useParams();
  const season = useApi(`/seasons/${id}`);
  const [team, setTeam] = useState(null);
  const { data, error, loading, reload } = useApi(`/seasons/${id}/squad${team ? `?team=${team}` : ''}`);
  const [xi, setXi] = useState([]); const [cap, setCap] = useState(null);
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(null);
  useEffect(() => { if (data) { setXi(data.xi); setCap(data.captainId); } }, [data]);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const byId = Object.fromEntries(data.players.map((p) => [p.id, p]));
  const toggle = (pid) => setXi((x) => (x.includes(pid) ? x.filter((y) => y !== pid) : x.length < 11 ? [...x, pid] : x));
  const move = (i, d) => setXi((x) => { const y = [...x]; const j = i + d; if (j < 0 || j >= y.length) return x; [y[i], y[j]] = [y[j], y[i]]; return y; });
  const overseas = xi.filter((pid) => byId[pid]?.isOverseas).length;
  const keepers = xi.filter((pid) => byId[pid]?.role === 'WICKETKEEPER').length;
  const bowlers = xi.filter((pid) => (byId[pid]?.bowlingRating || 0) >= 55).length;
  const save = async () => {
    setBusy(true); setMsg(null);
    try { const r = await api.put(`/seasons/${id}/xi`, { playerIds: xi, captainId: cap }); setMsg(r.data.warnings?.length ? `Saved. Note: ${r.data.warnings.join('; ')}` : 'Playing XI saved – used from your next match.'); reload(); } catch (e) { setMsg(errMsg(e)); } finally { setBusy(false); }
  };
  const reset = async () => { setBusy(true); try { await api.delete(`/seasons/${id}/xi`); setMsg('Back to the auto-picked best XI.'); reload(); } catch (e) { setMsg(errMsg(e)); } finally { setBusy(false); } };
  const teams = season.data ? Object.values(season.data.teams) : [];

  return (
    <div>
      <Link to={`/season/${id}`} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white"><ArrowLeft size={14} /> Season hub</Link>
      <PageHeader eyebrow="Squad & playing XI" title={data.team.name} subtitle={data.editable ? 'Pick 11 in batting order (max 4 overseas, at least one keeper). Injured players cannot play. Form changes after every match.' : 'View only'}
        actions={<select className="input" value={team || ''} onChange={(e) => setTeam(e.target.value || null)}><option value="">My team</option>{teams.map((t) => <option key={t.auctionTeamId} value={t.auctionTeamId}>{t.name}</option>)}</select>} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-sm">
            <thead><tr className="border-b border-white/[0.06] text-left text-xs uppercase tracking-wider text-slate-500"><th className="p-3">XI</th><th className="p-3">Player</th><th className="p-3">Role</th><th className="p-3">Form</th><th className="p-3">Season</th><th className="p-3 text-right">Price</th></tr></thead>
            <tbody>
              {data.players.sort((a, b) => b.overallRating - a.overallRating).map((p) => (
                <tr key={p.id} className={`border-b border-white/[0.04] ${xi.includes(p.id) ? 'bg-gold-400/[0.05]' : ''} ${p.injuredFor ? 'opacity-60' : ''}`}>
                  <td className="p-3"><input type="checkbox" disabled={!data.editable || p.injuredFor > 0} checked={xi.includes(p.id)} onChange={() => toggle(p.id)} /></td>
                  <td className="p-3"><Link to={`/players/${p.id}`} className="text-slate-100 hover:underline">{p.name}</Link>{p.isOverseas && <span className="ml-1.5 text-[10px] text-sky-300">OS</span>}
                    {p.injuredFor > 0 && <div className="flex items-center gap-1 text-[11px] text-red-300"><HeartPulse size={11} />{p.injury} – out for {p.injuredFor} match{p.injuredFor > 1 ? 'es' : ''}</div>}</td>
                  <td className="p-3 text-xs text-slate-400">{ROLE_SHORT[p.role]} · bat {p.battingRating} / bowl {p.bowlingRating}</td>
                  <td className="p-3"><FormBadge form={p.form} /></td>
                  <td className="p-3 text-xs text-slate-400">{p.stats ? `${p.stats.matches}m · ${p.stats.runs}r · ${p.stats.wickets}w · ${p.stats.points}pts` : '—'}</td>
                  <td className="p-3 text-right text-xs text-slate-400">{formatCr(p.price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card className="h-fit p-4">
          <div className="mb-2 flex items-center gap-2"><TeamBadge team={data.team} size={32} /><div className="font-semibold text-white">Playing XI ({xi.length}/11)</div></div>
          <div className="mb-3 flex flex-wrap gap-2 text-xs"><span className={`chip ${overseas > 4 ? 'border-red-500/50 text-red-300' : ''}`}>Overseas {overseas}/4</span><span className={`chip ${keepers < 1 ? 'border-red-500/50 text-red-300' : ''}`}>Keepers {keepers}</span><span className={`chip ${bowlers < 5 ? 'border-amber-500/50 text-amber-300' : ''}`}>Bowling options {bowlers}</span></div>
          <ol className="space-y-1">
            {xi.map((pid, i) => (
              <li key={pid} className="flex items-center gap-2 rounded-lg bg-white/[0.03] px-2 py-1.5 text-sm">
                <span className="w-5 text-xs text-slate-500">{i + 1}</span>
                <span className="flex-1 text-slate-100">{byId[pid]?.name}</span>
                {data.editable && <>
                  <label className="flex items-center gap-1 text-[11px] text-slate-400"><input type="radio" name="cap" checked={cap === pid} onChange={() => setCap(pid)} />C</label>
                  <button onClick={() => move(i, -1)} className="text-slate-500 hover:text-white"><ArrowUp size={14} /></button>
                  <button onClick={() => move(i, 1)} className="text-slate-500 hover:text-white"><ArrowDown size={14} /></button>
                </>}
              </li>
            ))}
          </ol>
          {data.editable && <div className="mt-4 flex gap-2">
            <button className="btn-primary flex-1" disabled={busy || xi.length !== 11} onClick={save}>{busy ? <Spinner /> : <Save size={16} />} Save XI</button>
            {data.custom && <button className="btn-ghost" disabled={busy} onClick={reset} title="Use the auto-picked XI"><RotateCcw size={16} /></button>}
          </div>}
          {msg && <div className="mt-3 text-sm text-slate-300">{msg}</div>}
        </Card>
      </div>
    </div>
  );
}
