// Lightweight SVG charts (no chart library needed).
export function Donut({ data, size = 140, thickness = 18, center }) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  const r = (size - thickness) / 2; const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="flex items-center gap-5">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={thickness} />
        {data.map((d) => {
          const len = (d.value / total) * c;
          const el = <circle key={d.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={d.color} strokeWidth={thickness} strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-offset} />;
          offset += len; return el;
        })}
        {center && <text x="50%" y="50%" textAnchor="middle" dominantBaseline="central" className="rotate-90 fill-white text-xl font-bold" style={{ transformOrigin: 'center' }}>{center}</text>}
      </svg>
      <div className="space-y-1.5">
        {data.map((d) => (
          <div key={d.label} className="flex items-center gap-2 text-xs"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: d.color }} /><span className="text-slate-400">{d.label}</span><span className="font-semibold text-slate-200">{d.value}</span></div>
        ))}
      </div>
    </div>
  );
}

export function HBars({ data, format = (v) => v, max }) {
  const m = max ?? Math.max(...data.map((d) => d.value), 1);
  return (
    <div className="space-y-2">
      {data.map((d) => (
        <div key={d.label} className="flex items-center gap-3 text-xs">
          <div className="w-14 shrink-0 font-semibold text-slate-300">{d.label}</div>
          <div className="h-5 flex-1 overflow-hidden rounded-md bg-white/[0.04]"><div className="h-full rounded-md" style={{ width: `${(d.value / m) * 100}%`, background: d.color || '#e8c25a' }} /></div>
          <div className="w-16 shrink-0 text-right tabular-nums text-slate-300">{format(d.value)}</div>
        </div>
      ))}
    </div>
  );
}

export function Radar({ values, labels, size = 220, color = '#e8c25a' }) {
  const n = values.length; const cx = size / 2; const cy = size / 2; const R = size / 2 - 48;
  const pt = (i, v) => { const a = (Math.PI * 2 * i) / n - Math.PI / 2; return [cx + Math.cos(a) * R * (v / 100), cy + Math.sin(a) * R * (v / 100)]; };
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      {[25, 50, 75, 100].map((g) => <polygon key={g} points={values.map((_, i) => pt(i, g).join(',')).join(' ')} fill="none" stroke="rgba(255,255,255,0.07)" />)}
      <polygon points={values.map((v, i) => pt(i, v).join(',')).join(' ')} fill={`${color}33`} stroke={color} strokeWidth="2" />
      {labels.map((l, i) => { const [x, y] = pt(i, 118); return <text key={l} x={x} y={y} textAnchor="middle" dominantBaseline="central" className="fill-slate-400 text-[9px]">{l}</text>; })}
    </svg>
  );
}
