import { memo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

// Top-down 2D cricket field. The striker is near the top of the pitch, the bowler runs in from the bottom.
// Each ball event animates: delivery → bat → where the ball went (gap, boundary, over the rope, stumps…).
const C = 160; const R = 150; const STRIKER = { x: 160, y: 140 }; const BOWLER = { x: 160, y: 188 };
const FIELDERS = [20, 65, 110, 150, 200, 245, 290, 330, 0].map((a, i) => {
  const d = i % 3 === 0 ? 0.88 : i % 3 === 1 ? 0.55 : 0.72;
  const rad = (a * Math.PI) / 180;
  return { x: C + Math.sin(rad) * R * d, y: STRIKER.y + Math.cos(rad) * R * d * 0.95 };
}).filter((p) => (p.x - C) ** 2 + (p.y - C) ** 2 < (R - 6) ** 2);

function target(e) {
  const a = ((e.shot?.angle ?? 0) * Math.PI) / 180;
  const depth = e.shot?.depth ?? 0.5;
  let d;
  if (e.o === 'W') {
    const k = e.wicket?.kind;
    if (k === 'bowled' || k === 'lbw' || k === 'hit wicket') return { x: STRIKER.x, y: STRIKER.y - 6, fade: false };
    if (k === 'stumped') return { x: STRIKER.x, y: STRIKER.y - 14, fade: false };
    d = k === 'run out' ? 70 : 60 + depth * 70;
  } else if (e.o === 'WD') return { x: STRIKER.x + (depth > 0.5 ? 26 : -26), y: STRIKER.y - 14, fade: false };
  else if (e.o === 'LB') d = 40;
  else {
    const r = e.r;
    d = r === 0 ? 18 + depth * 12 : r === 1 ? 50 + depth * 30 : r === 2 ? 85 + depth * 25 : r === 3 ? 125 + depth * 10 : r === 4 ? R + 2 : R + 30;
  }
  const x = C + Math.sin(a) * d; const y = STRIKER.y + Math.cos(a) * d;
  return { x, y, fade: e.r === 6 };
}

const BURST = (e) => {
  if (!e) return null;
  if (e.o === 'W') return { t: 'OUT!', c: '#f87171' };
  if (e.o === 'WD') return { t: 'WIDE', c: '#93c5fd' };
  if (e.o === 'NB') return { t: 'NO BALL', c: '#fcd34d' };
  if (e.r === 6) return { t: 'SIX!', c: '#e8c25a' };
  if (e.r === 4) return { t: 'FOUR!', c: '#34d399' };
  if (e.milestone) return { t: e.milestone.type === 100 ? '100!' : '50!', c: '#e8c25a' };
  return null;
};

function Field2D({ event, duration = 0.9, batColor = '#e8c25a', bowlColor = '#60a5fa' }) {
  const tg = event ? target(event) : null;
  const burst = BURST(event);
  const boundary = event && (event.r === 4 || event.r === 6) && event.o !== 'W';
  return (
    <svg viewBox="0 0 320 320" className="h-full w-full select-none" role="img" aria-label="Cricket field">
      <defs>
        <radialGradient id="grass" cx="50%" cy="50%" r="50%"><stop offset="0%" stopColor="#2f7a3a" /><stop offset="100%" stopColor="#1d5a29" /></radialGradient>
        <pattern id="stripes" width="24" height="320" patternUnits="userSpaceOnUse"><rect width="12" height="320" fill="rgba(255,255,255,0.025)" /></pattern>
      </defs>
      <circle cx={C} cy={C} r={R + 8} fill="#123d1c" />
      <circle cx={C} cy={C} r={R} fill="url(#grass)" />
      <circle cx={C} cy={C} r={R} fill="url(#stripes)" />
      <motion.circle cx={C} cy={C} r={R} fill="none" stroke="#f8fafc" strokeWidth={boundary ? 3 : 1.5} strokeOpacity={boundary ? 0.9 : 0.5}
        key={boundary ? `b${event.n}` : 'rope'} initial={boundary ? { strokeOpacity: 1 } : false} animate={{ strokeOpacity: boundary ? [1, 0.3, 1, 0.5] : 0.5 }} transition={{ duration: 1.2 }} />
      <circle cx={C} cy={C} r={78} fill="none" stroke="#fff" strokeOpacity={0.25} strokeDasharray="3 5" />
      {/* pitch */}
      <rect x={152} y={132} width={16} height={60} rx={2} fill="#c8b07a" />
      <line x1={150} x2={170} y1={138} y2={138} stroke="#fff" strokeWidth={1} />
      <line x1={150} x2={170} y1={186} y2={186} stroke="#fff" strokeWidth={1} />
      <rect x={157.5} y={133} width={5} height={2} fill="#fef3c7" /><rect x={157.5} y={189} width={5} height={2} fill="#fef3c7" />
      {/* fielders */}
      {FIELDERS.map((f, i) => <circle key={i} cx={f.x} cy={f.y} r={4} fill={bowlColor} stroke="#0b1220" strokeWidth={1} />)}
      <circle cx={160} cy={126} r={4} fill={bowlColor} stroke="#0b1220" />{/* keeper */}
      <circle cx={BOWLER.x + 6} cy={BOWLER.y + 6} r={4.5} fill={bowlColor} stroke="#fff" strokeWidth={1} />
      <circle cx={STRIKER.x + 5} cy={STRIKER.y} r={4.5} fill={batColor} stroke="#fff" strokeWidth={1} />
      <circle cx={BOWLER.x - 6} cy={BOWLER.y - 2} r={4} fill={batColor} stroke="#fff" strokeWidth={0.8} opacity={0.85} />
      {/* ball */}
      {event && tg && (
        <motion.circle key={`ball-${event.n}`} r={event.r === 6 && event.o !== 'W' ? 4.2 : 3.2} fill="#fff" stroke="#b91c1c" strokeWidth={1}
          initial={{ cx: BOWLER.x, cy: BOWLER.y, opacity: 1 }}
          animate={{ cx: [BOWLER.x, STRIKER.x, tg.x], cy: [BOWLER.y, STRIKER.y + 2, tg.y], opacity: tg.fade ? [1, 1, 0.15] : 1 }}
          transition={{ duration, times: [0, 0.32, 1], ease: 'easeOut' }} />
      )}
      {event && tg && event.r >= 1 && event.o !== 'W' && event.o !== 'WD' && (
        <motion.line key={`trail-${event.n}`} x1={STRIKER.x} y1={STRIKER.y} x2={tg.x} y2={tg.y} stroke="#fff" strokeOpacity={0.25} strokeDasharray="2 3"
          initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: duration * 0.32, duration: duration * 0.68 }} />
      )}
      {event?.o === 'W' && ['bowled', 'lbw', 'hit wicket', 'stumped'].includes(event.wicket?.kind) && (
        <motion.g key={`stumps-${event.n}`} initial={{ rotate: 0 }} animate={{ rotate: [0, -25, 15] }} transition={{ delay: duration * 0.35, duration: 0.4 }} style={{ originX: '160px', originY: '134px' }}>
          <rect x={157.5} y={128} width={5} height={7} fill="#f87171" />
        </motion.g>
      )}
      <AnimatePresence>
        {burst && (
          <motion.text key={`burst-${event.n}`} x={C} y={70} textAnchor="middle" fontSize="30" fontWeight="800" fill={burst.c} stroke="#0b1220" strokeWidth="1"
            initial={{ opacity: 0, scale: 0.5 }} animate={{ opacity: [0, 1, 1, 0], scale: [0.5, 1.15, 1, 1] }} transition={{ delay: duration * 0.4, duration: 1.4 }}
            style={{ originX: '160px', originY: '60px', fontFamily: 'inherit' }}>{burst.t}</motion.text>
        )}
      </AnimatePresence>
    </svg>
  );
}
export default memo(Field2D);
