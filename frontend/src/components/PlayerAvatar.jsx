import { useState } from 'react';
import { initials } from '../utils/format.js';

const ROLE_BG = { BATTER: 'from-sky-600 to-sky-900', BOWLER: 'from-emerald-600 to-emerald-900', ALL_ROUNDER: 'from-violet-600 to-violet-900', WICKETKEEPER: 'from-amber-600 to-amber-900' };

export default function PlayerAvatar({ player, size = 48, className = '' }) {
  const [broken, setBroken] = useState(false);
  const s = { width: size, height: size };
  if (player?.imageUrl && !broken) return <img src={player.imageUrl} alt={player.fullName} style={s} onError={() => setBroken(true)} className={`rounded-full object-cover ring-1 ring-white/10 ${className}`} />;
  return (
    <div style={{ ...s, fontSize: size * 0.36 }} className={`flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br font-semibold text-white ring-1 ring-white/15 ${ROLE_BG[player?.role] || 'from-slate-600 to-slate-800'} ${className}`}>
      {initials(player?.fullName)}
    </div>
  );
}
