import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, Inbox, Loader2, X } from 'lucide-react';

export function Card({ className = '', children, ...rest }) {
  return <div className={`card ${className}`} {...rest}>{children}</div>;
}

export function PageHeader({ title, subtitle, eyebrow, actions }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && <div className="mb-1 text-xs font-semibold uppercase tracking-[0.2em] text-gold-400">{eyebrow}</div>}
        <h1 className="h-display text-3xl font-bold text-white sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-1 max-w-2xl text-sm text-slate-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Spinner({ className = '' }) { return <Loader2 className={`animate-spin ${className}`} size={18} />; }

export function Loading({ label = 'Loading…' }) {
  return <div className="flex min-h-[40vh] items-center justify-center gap-3 text-slate-400"><Spinner /> {label}</div>;
}

export function ErrorState({ message, onRetry }) {
  return (
    <Card className="card-pad mx-auto my-10 max-w-lg text-center">
      <AlertTriangle className="mx-auto mb-3 text-red-400" />
      <p className="text-sm text-slate-300">{message}</p>
      {onRetry && <button className="btn-ghost mt-4" onClick={onRetry}>Try again</button>}
    </Card>
  );
}

export function EmptyState({ title, text, action }) {
  return (
    <Card className="card-pad py-12 text-center">
      <Inbox className="mx-auto mb-3 text-slate-500" />
      <div className="font-semibold text-slate-200">{title}</div>
      {text && <p className="mx-auto mt-1 max-w-md text-sm text-slate-400">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </Card>
  );
}

export function ScoreBar({ label, value, max = 100, color = '#e8c25a', hint }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs"><span className="text-slate-400">{label}</span><span className="font-semibold tabular-nums text-slate-200">{value == null ? '—' : Number(value).toFixed(1)}{hint && <span className="ml-1 text-slate-500">{hint}</span>}</span></div>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]"><motion.div initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.8 }} className="h-full rounded-full" style={{ background: color }} /></div>
    </div>
  );
}

export function Stat({ label, value, sub, accent }) {
  return (
    <div className="rounded-xl border border-white/[0.05] bg-white/[0.02] p-3.5">
      <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500">{label}</div>
      <div className={`mt-1 text-xl font-bold tabular-nums ${accent || 'text-white'}`}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div role="dialog" aria-modal="true" aria-label={title} className={`card max-h-[90vh] w-full overflow-auto ${wide ? 'max-w-4xl' : 'max-w-lg'}`} initial={{ y: 20, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: 20, opacity: 0 }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4">
              <h3 className="font-semibold text-white">{title}</h3>
              <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-white/5 hover:text-white" aria-label="Close"><X size={18} /></button>
            </div>
            <div className="p-5">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="inline-flex flex-wrap gap-1 rounded-xl border border-white/[0.06] bg-ink-900 p-1">
      {tabs.map((t) => (
        <button key={t.value} onClick={() => onChange(t.value)} className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${value === t.value ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-slate-200'}`}>{t.label}</button>
      ))}
    </div>
  );
}

export function Alert({ type = 'error', children }) {
  const cls = type === 'error' ? 'border-red-500/30 bg-red-500/10 text-red-200' : type === 'success' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200' : 'border-sky-500/30 bg-sky-500/10 text-sky-200';
  return <div className={`rounded-xl border px-3.5 py-2.5 text-sm ${cls}`}>{children}</div>;
}

export function Select({ value, onChange, options, className = '' }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={`input ${className}`}>
      {options.map((o) => <option key={o.value} value={o.value} className="bg-ink-900">{o.label}</option>)}
    </select>
  );
}
