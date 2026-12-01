import { Link } from 'react-router-dom';
import { Plane } from 'lucide-react';
import PlayerAvatar from './PlayerAvatar.jsx';
import { formatCr, ROLE_LABEL, ratingColor } from '../utils/format.js';

export default function PlayerCard({ player, price, badge, to, extra }) {
  const body = (
    <div className="group flex items-center gap-3 rounded-xl border border-white/[0.05] bg-white/[0.02] p-3 transition hover:border-white/15 hover:bg-white/[0.04]">
      <PlayerAvatar player={player} size={44} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate font-semibold text-slate-100">{player.fullName}</span>
          {player.isOverseas && <Plane size={12} className="shrink-0 text-sky-300" title="Overseas" />}
          {badge}
        </div>
        <div className="truncate text-xs text-slate-400">{ROLE_LABEL[player.role]} · {player.country}{player.isUncapped ? ' · Uncapped' : ''}</div>
        {extra}
      </div>
      <div className="text-right">
        <div className={`text-lg font-bold tabular-nums ${ratingColor(player.overallRating)}`} title="Game rating (editorial estimate)">{player.overallRating}</div>
        {price != null && <div className="text-xs font-semibold text-gold-300">{formatCr(price)}</div>}
      </div>
    </div>
  );
  return to ? <Link to={to}>{body}</Link> : body;
}
