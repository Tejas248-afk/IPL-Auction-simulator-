import { useState } from 'react';
import { useNavigate, useParams, Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Rocket, Users, User } from 'lucide-react';
import { useApi } from '../hooks/useApi.js';
import { api, errMsg } from '../services/api.js';
import { Card, PageHeader, Loading, ErrorState, Alert, Spinner } from '../components/ui.jsx';
import TeamBadge from '../components/TeamBadge.jsx';
import { formatCr } from '../utils/format.js';

const DIFF = {
  EASY: 'Conservative AI spending – more bargains for you.',
  MEDIUM: 'Balanced, competitive bidding with sensible squad planning.',
  HARD: 'Aggressive valuations, sharper squad planning and tighter purse management.',
};

export default function AuctionConfig() {
  const { teamCode } = useParams();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const teams = useApi('/teams');
  const cfg = useApi('/config');
  const [form, setForm] = useState({ difficulty: null, speed: 'NORMAL', name: '', countdown: null, multiplayer: params.get('mode') === 'room' });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(null);
  if (teams.loading || cfg.loading) return <Loading />;
  if (teams.error || cfg.error) return <ErrorState message={teams.error || cfg.error} />;
  const team = teams.data.teams.find((t) => t.code === teamCode);
  if (!team) return <ErrorState message="Unknown franchise." />;
  const c = cfg.data.config;
  const difficulty = form.difficulty || c.defaultDifficulty;
  const countdown = form.countdown ?? c.countdownSeconds;
  const create = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await api.post('/auctions', { teamCode, difficulty, speed: form.speed, name: form.name || undefined, overrides: { countdownSeconds: Number(countdown) }, multiplayer: form.multiplayer });
      nav(`/auction/${r.data.auction.id}`);
    } catch (e) { setErr(errMsg(e)); setBusy(false); }
  };
  return (
    <div>
      <Link to="/new" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white"><ArrowLeft size={14} /> Change franchise</Link>
      <PageHeader eyebrow="Step 2 of 2" title="Auction configuration" subtitle="Custom game rules – not official IPL regulations." />
      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="card-pad lg:col-span-2">
          <div className="space-y-6">
            <div>
              <label className="label">Mode</label>
              <div className="grid gap-2 sm:grid-cols-2">
                {[[false, User, 'Single player', 'You vs nine AI managers'], [true, Users, 'Multiplayer room', 'Get a code – friends join and pick the other franchises; AI fills the rest']].map(([v, Icon, l, d]) => (
                  <button key={l} onClick={() => setForm({ ...form, multiplayer: v })} className={`flex gap-3 rounded-xl border p-3.5 text-left transition ${form.multiplayer === v ? 'border-gold-400/60 bg-gold-400/10' : 'border-white/10 hover:border-white/20'}`}>
                    <Icon size={18} className="mt-0.5 shrink-0 text-gold-300" /><div><div className="font-semibold text-white">{l}</div><div className="mt-0.5 text-xs text-slate-400">{d}</div></div>
                  </button>
                ))}
              </div>
            </div>
            <div><label className="label">Auction name (optional)</label><input className="input" maxLength={60} placeholder={`My ${team.shortName} auction`} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div>
              <label className="label">AI difficulty</label>
              <div className="grid gap-2 sm:grid-cols-3">
                {cfg.data.difficulties.map((d) => (
                  <button key={d.key} onClick={() => setForm({ ...form, difficulty: d.key })} className={`rounded-xl border p-3.5 text-left transition ${difficulty === d.key ? 'border-gold-400/60 bg-gold-400/10' : 'border-white/10 hover:border-white/20'}`}>
                    <div className="font-semibold text-white">{d.label}</div><div className="mt-1 text-xs text-slate-400">{DIFF[d.key]}</div>
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label">Auction pace</label>
                <div className="grid grid-cols-2 gap-2">
                  {[['NORMAL', 'Broadcast', 'Full countdown, TV-style pacing'], ['FAST', 'Fast', 'Half countdown, quicker AI']].map(([k, l, d]) => (
                    <button key={k} onClick={() => setForm({ ...form, speed: k })} className={`rounded-xl border p-3 text-left ${form.speed === k ? 'border-gold-400/60 bg-gold-400/10' : 'border-white/10 hover:border-white/20'}`}><div className="text-sm font-semibold">{l}</div><div className="text-[11px] text-slate-400">{d}</div></button>
                  ))}
                </div>
              </div>
              <div>
                <label className="label">Countdown after last bid: {countdown}s</label>
                <input type="range" min={3} max={20} value={countdown} onChange={(e) => setForm({ ...form, countdown: Number(e.target.value) })} className="mt-3 w-full accent-[#e8c25a]" />
              </div>
            </div>
            {err && <Alert>{err}</Alert>}
            <button className="btn-primary w-full py-3 text-base" onClick={create} disabled={busy}>{busy ? <Spinner /> : <Rocket size={18} />} Create auction</button>
          </div>
        </Card>
        <Card className="card-pad">
          <div className="mb-4 flex items-center gap-3"><TeamBadge team={team} size={52} /><div><div className="text-xs text-slate-500">You will own</div><div className="font-semibold text-white">{team.name}</div></div></div>
          <div className="space-y-2.5 text-sm">
            {[['Starting purse', formatCr(c.startingPurse)], ['Squad size', `${c.squadSize} players`], ['Overseas limit', `${c.overseasLimit} per squad`], ['Minimum Indian players', c.minIndian], ['Role minimums', `${c.minBatters} BAT · ${c.minBowlers} BOWL · ${c.minAllRounders} AR · ${c.minWicketkeepers} WK`],
              ['Bid increments', c.bidIncrements.map((t) => `+${formatCr(t.step)}${t.upTo ? ` < ${formatCr(t.upTo)}` : ''}`).join(' · ')]].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 border-b border-white/[0.04] pb-2"><span className="text-slate-400">{k}</span><span className="text-right font-medium text-slate-200">{v}</span></div>
            ))}
          </div>
          <p className="mt-4 text-xs text-slate-500">You must keep enough purse to fill every remaining slot at the minimum price. The server enforces all budget and squad rules.</p>
        </Card>
      </div>
    </div>
  );
}
