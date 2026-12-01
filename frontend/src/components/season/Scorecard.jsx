import { memo, useState } from 'react';
import { howOut } from '../../utils/matchCommentator.js';

const overs = (balls) => `${Math.floor(balls / 6)}${balls % 6 ? `.${balls % 6}` : ''}`;
export const namesOf = (view) => {
  const m = {};
  for (const t of Object.values(view?.teams || {})) for (const p of t.xi) m[p.id] = p.name;
  return m;
};

function Scorecard({ view }) {
  const [sel, setSel] = useState(null);
  if (!view?.innings?.length) return <div className="p-4 text-sm text-slate-500">The scorecard appears after the first ball.</div>;
  const names = namesOf(view);
  const idx = sel ?? Math.max(0, view.innings.length - 1);
  const inn = view.innings[Math.min(idx, view.innings.length - 1)];
  const team = view.teams[inn.batKey];
  const ex = inn.extras; const exTotal = ex.wd + ex.nb + ex.lb + ex.b;
  return (
    <div>
      <div className="flex gap-1 overflow-x-auto border-b border-white/[0.06] p-2">
        {view.innings.map((i, k) => (
          <button key={k} onClick={() => setSel(k)} className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold ${k === idx ? 'bg-gold-400/15 text-gold-300' : 'text-slate-400'}`}>
            {view.teams[i.batKey].shortName}{i.isSuper ? ' (Super Over)' : ''} {i.runs}/{i.wkts}
          </button>
        ))}
      </div>
      <div className="overflow-x-auto p-3">
        <table className="w-full min-w-[520px] text-sm">
          <thead><tr className="text-left text-[11px] uppercase tracking-wider text-slate-500"><th className="py-1.5">{team.name} batting</th><th /><th className="text-right">R</th><th className="text-right">B</th><th className="text-right">4s</th><th className="text-right">6s</th><th className="text-right">SR</th></tr></thead>
          <tbody>
            {inn.batters.map((b) => (
              <tr key={b.id} className="border-t border-white/[0.04]">
                <td className="py-1.5 pr-2 text-slate-100">{b.name}{b.id === team.captainId ? ' (c)' : ''}{b.id === team.keeperId ? ' †' : ''}</td>
                <td className="pr-2 text-xs text-slate-400">{howOut(b, names)}</td>
                <td className="text-right font-semibold tabular-nums text-white">{b.runs}</td><td className="text-right tabular-nums text-slate-400">{b.balls}</td>
                <td className="text-right tabular-nums text-slate-400">{b.fours}</td><td className="text-right tabular-nums text-slate-400">{b.sixes}</td>
                <td className="text-right tabular-nums text-slate-400">{b.balls ? ((b.runs / b.balls) * 100).toFixed(1) : '-'}</td>
              </tr>
            ))}
            <tr className="border-t border-white/[0.04] text-slate-400"><td className="py-1.5">Extras</td><td className="text-xs">wd {ex.wd}, nb {ex.nb}, lb {ex.lb}</td><td className="text-right tabular-nums">{exTotal}</td><td colSpan={4} /></tr>
            <tr className="border-t border-white/[0.08] font-semibold text-white"><td className="py-1.5">Total</td><td className="text-xs text-slate-400">{overs(inn.legal)} overs{inn.target ? ` · target ${inn.target}` : ''}</td><td className="text-right tabular-nums">{inn.runs}/{inn.wkts}</td><td colSpan={4} /></tr>
          </tbody>
        </table>
        {inn.yetToBat.length > 0 && <div className="mt-2 text-xs text-slate-500">Yet to bat: {inn.yetToBat.map((p) => p.name).join(', ')}</div>}
        {inn.fow.length > 0 && <div className="mt-1 text-xs text-slate-500">Fall of wickets: {inn.fow.map((f) => `${f.runs}-${f.wkt} (${f.name}, ${f.over})`).join(', ')}</div>}
        <table className="mt-4 w-full min-w-[420px] text-sm">
          <thead><tr className="text-left text-[11px] uppercase tracking-wider text-slate-500"><th className="py-1.5">Bowling</th><th className="text-right">O</th><th className="text-right">M</th><th className="text-right">R</th><th className="text-right">W</th><th className="text-right">Econ</th><th className="text-right">Dots</th></tr></thead>
          <tbody>
            {inn.bowlers.map((b) => (
              <tr key={b.id} className="border-t border-white/[0.04]">
                <td className="py-1.5 text-slate-100">{b.name}</td><td className="text-right tabular-nums">{overs(b.legal)}</td><td className="text-right tabular-nums text-slate-400">{b.maidens}</td>
                <td className="text-right tabular-nums">{b.runs}</td><td className="text-right font-semibold tabular-nums text-white">{b.wkts}</td>
                <td className="text-right tabular-nums text-slate-400">{b.legal ? ((b.runs / b.legal) * 6).toFixed(2) : '-'}</td><td className="text-right tabular-nums text-slate-400">{b.dots}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
export default memo(Scorecard);
