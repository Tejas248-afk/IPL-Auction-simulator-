import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Crown, Shield, ArrowUp, ArrowDown, RotateCcw, Save, Plane, Pencil } from 'lucide-react';
import { useApi } from '../hooks/useApi.js';
import { api, errMsg } from '../services/api.js';
import { Card, PageHeader, Loading, ErrorState, Alert, Spinner } from '../components/ui.jsx';
import { NotComplete } from './Results.jsx';
import TeamBadge from '../components/TeamBadge.jsx';
import PlayerAvatar from '../components/PlayerAvatar.jsx';
import { ROLE_SHORT, formatCr } from '../utils/format.js';

const bowlOpt = (p) => p.bowlingRating >= 55;

export default function BestXI() {
  const { id } = useParams();
  const squads = useApi(`/auctions/${id}/squads`);
  const [atId, setAtId] = useState(null);
  const human = squads.data?.teams.find((t) => t.isMine) || squads.data?.teams[0];
  const sel = atId || human?.auctionTeamId;
  const xi = useApi(sel && squads.data?.auction.status === 'COMPLETED' ? `/auctions/${id}/xi/${sel}` : null, [sel]);
  const [edit, setEdit] = useState(null); // { ids, captainId, viceCaptainId }
  const [preview, setPreview] = useState(null);
  const [msg, setMsg] = useState(null); const [busy, setBusy] = useState(false);

  useEffect(() => { setEdit(null); setPreview(null); setMsg(null); }, [sel]);
  useEffect(() => {
    if (!edit) return;
    api.post(`/auctions/${id}/xi/${sel}/preview`, { playerIds: edit.ids }).then((r) => setPreview(r.data)).catch(() => {});
  }, [edit, id, sel]);

  const byId = useMemo(() => new Map((xi.data?.squad || []).map((p) => [p.id, p])), [xi.data]);
  if (squads.loading) return <Loading />;
  if (squads.error) return <ErrorState message={squads.error} />;
  if (squads.data.auction.status !== 'COMPLETED') return <NotComplete id={id} />;
  if (xi.loading || !xi.data) return xi.error ? <ErrorState message={xi.error} /> : <Loading />;

  const data = xi.data;
  const players = edit ? edit.ids.map((pid) => byId.get(pid)) : data.xi.players;
  const captainId = edit ? edit.captainId : data.xi.captainId;
  const vcId = edit ? edit.viceCaptainId : data.xi.viceCaptainId;
  const bench = data.squad.filter((p) => !players.some((x) => x.id === p.id));
  const strength = edit ? preview?.strength : data.xi.strength;
  const delta = strength != null ? strength - data.xi.autoStrength : 0;

  const startEdit = () => setEdit({ ids: data.xi.players.map((p) => p.id), captainId: data.xi.captainId, viceCaptainId: data.xi.viceCaptainId });
  const move = (i, d) => { const ids = [...edit.ids]; const j = i + d; if (j < 0 || j >= ids.length) return; [ids[i], ids[j]] = [ids[j], ids[i]]; setEdit({ ...edit, ids }); };
  const swap = (outId, inId) => setEdit({ ...edit, swapOut: null, ids: edit.ids.map((x) => (x === outId ? inId : x)), captainId: edit.captainId === outId ? inId : edit.captainId, viceCaptainId: edit.viceCaptainId === outId ? inId : edit.viceCaptainId });
  const [swapOut, setSwapOut] = [edit?.swapOut, (v) => setEdit({ ...edit, swapOut: v })];
  const save = async () => {
    setBusy(true); setMsg(null);
    try { await api.put(`/auctions/${id}/xi/${sel}`, { playerIds: edit.ids, captainId: edit.captainId, viceCaptainId: edit.viceCaptainId }); await xi.reload(); setEdit(null); setMsg({ type: 'success', text: 'Playing XI saved.' }); } catch (e) { setMsg({ type: 'error', text: errMsg(e) }); } finally { setBusy(false); }
  };
  const reset = async () => { setBusy(true); try { await api.post(`/auctions/${id}/xi/${sel}/reset`); await xi.reload(); setEdit(null); setMsg({ type: 'success', text: 'Restored the auto-generated XI.' }); } catch (e) { setMsg({ type: 'error', text: errMsg(e) }); } finally { setBusy(false); } };

  return (
    <div>
      <PageHeader eyebrow="Best playing XI" title={data.team.name} subtitle="Auto-selected from the full squad: max 4 overseas, at least one wicketkeeper, five bowling options and six recognised batters."
        actions={data.isMine && (edit ? <><button className="btn-ghost" onClick={() => setEdit(null)}>Cancel</button><button className="btn-primary" onClick={save} disabled={busy || (preview?.issues?.length ?? 0) > 0}>{busy ? <Spinner /> : <Save size={16} />} Save XI</button></>
          : <><button className="btn-ghost" onClick={reset} disabled={busy || !data.xi.isCustom}><RotateCcw size={16} /> Auto XI</button><button className="btn-primary" onClick={startEdit}><Pencil size={16} /> Edit my XI</button></>)} />
      <div className="mb-5 flex flex-wrap gap-2">{squads.data.teams.map((t) => <button key={t.auctionTeamId} onClick={() => setAtId(t.auctionTeamId)} className={`rounded-xl border p-1 ${sel === t.auctionTeamId ? 'border-gold-400' : 'border-transparent opacity-60 hover:opacity-100'}`}><TeamBadge team={t.team} size={36} /></button>)}</div>
      {msg && <div className="mb-4"><Alert type={msg.type}>{msg.text}</Alert></div>}
      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <Card className="p-3">
          {players.map((p, i) => (
            <div key={p.id} className={`flex items-center gap-3 rounded-xl p-2.5 ${swapOut === p.id ? 'bg-gold-400/10' : 'hover:bg-white/[0.03]'}`}>
              <div className="w-6 text-center text-lg font-bold text-slate-500">{i + 1}</div>
              <PlayerAvatar player={p} size={40} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 font-medium text-white">{p.fullName}{p.id === captainId && <span className="flex items-center gap-0.5 rounded bg-gold-400 px-1.5 text-[10px] font-bold text-ink-950"><Crown size={10} />C</span>}{p.id === vcId && <span className="rounded bg-slate-300 px-1.5 text-[10px] font-bold text-ink-950">VC</span>}{p.isOverseas && <Plane size={11} className="text-sky-300" />}</div>
                <div className="text-xs text-slate-400">{ROLE_SHORT[p.role]} · {i < 2 ? 'Opener' : i < 4 ? 'Top order' : i < 7 ? 'Middle / finisher' : 'Lower order'}{bowlOpt(p) ? ` · bowls ${p.bowlingType === 'SPIN' ? 'spin' : 'pace'}` : ''}</div>
              </div>
              <div className="hidden text-right text-xs text-slate-400 sm:block">BAT {p.battingRating} · BOWL {p.bowlingRating}</div>
              {edit && (
                <div className="flex items-center gap-1">
                  <button className="rounded p-1 hover:bg-white/10" onClick={() => move(i, -1)} aria-label="Move up"><ArrowUp size={14} /></button>
                  <button className="rounded p-1 hover:bg-white/10" onClick={() => move(i, 1)} aria-label="Move down"><ArrowDown size={14} /></button>
                  <button className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${p.id === captainId ? 'bg-gold-400 text-ink-950' : 'bg-white/10'}`} onClick={() => setEdit({ ...edit, captainId: p.id, viceCaptainId: edit.viceCaptainId === p.id ? edit.captainId : edit.viceCaptainId })}>C</button>
                  <button className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${p.id === vcId ? 'bg-slate-300 text-ink-950' : 'bg-white/10'}`} onClick={() => setEdit({ ...edit, viceCaptainId: p.id, captainId: edit.captainId === p.id ? edit.viceCaptainId : edit.captainId })}>VC</button>
                  <button className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold" onClick={() => setSwapOut(swapOut === p.id ? null : p.id)}>Swap</button>
                </div>
              )}
            </div>
          ))}
        </Card>
        <div className="space-y-4">
          <Card className="card-pad text-center">
            <div className="text-xs uppercase tracking-wider text-slate-500">XI strength</div>
            <div className="h-display text-5xl font-bold text-gold-300">{strength != null ? strength.toFixed(1) : '…'}</div>
            <div className={`text-sm ${delta > 0.05 ? 'text-emerald-300' : delta < -0.05 ? 'text-red-300' : 'text-slate-400'}`}>{Math.abs(delta) < 0.05 ? 'Same as the auto-generated XI' : `${delta > 0 ? '+' : ''}${delta.toFixed(1)} vs auto XI (${data.xi.autoStrength.toFixed(1)})`}</div>
            {data.xi.isCustom && !edit && <div className="mt-1 text-xs text-slate-500">Custom XI</div>}
            {preview?.issues?.length > 0 && edit && <div className="mt-3 space-y-1 text-left text-xs text-red-300">{preview.issues.map((x) => <div key={x}>• {x}</div>)}</div>}
            <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
              <div className="rounded-lg bg-white/[0.03] p-2"><div className="text-slate-500">Overseas</div><b>{players.filter((p) => p.isOverseas).length}/4</b></div>
              <div className="rounded-lg bg-white/[0.03] p-2"><div className="text-slate-500">Bowling opts</div><b>{players.filter(bowlOpt).length}</b></div>
              <div className="rounded-lg bg-white/[0.03] p-2"><div className="text-slate-500">Keepers</div><b>{players.filter((p) => p.role === 'WICKETKEEPER').length}</b></div>
            </div>
          </Card>
          <Card className="p-3">
            <div className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider text-slate-400">Bench ({bench.length}){edit && swapOut && <span className="ml-1 normal-case text-gold-300">– pick a replacement</span>}</div>
            {bench.map((p) => (
              <button key={p.id} data-bench="1" disabled={!edit || !swapOut} onClick={() => { swap(swapOut, p.id); }} className="flex w-full items-center gap-2 rounded-lg p-2 text-left text-sm enabled:hover:bg-gold-400/10 disabled:cursor-default">
                <PlayerAvatar player={p} size={28} /><span className="flex-1 truncate">{p.fullName}</span><span className="text-xs text-slate-500">{ROLE_SHORT[p.role]} · {p.overallRating}</span><span className="text-[10px] text-slate-600">{formatCr(p.price, { short: true })}</span>
              </button>
            ))}
          </Card>
        </div>
      </div>
    </div>
  );
}
