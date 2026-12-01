import { ShieldCheck, ShieldAlert } from 'lucide-react';
import { stat } from '../utils/format.js';

/** Verified IPL statistics. Missing values are shown as "—" and the block is clearly labelled when unverified. */
export default function PlayerStats({ player, compact = false }) {
  const bat = [['Matches', stat(player.iplMatches)], ['Runs', stat(player.iplRuns)], ['Average', stat(player.iplBattingAverage, 2)], ['Strike rate', stat(player.iplStrikeRate, 2)], ['Highest', stat(player.iplHighestScore)], ['100s / 50s', player.iplHundreds == null && player.iplFifties == null ? '—' : `${stat(player.iplHundreds)} / ${stat(player.iplFifties)}`]];
  const bowl = [['Wickets', stat(player.iplWickets)], ['Bowl avg', stat(player.iplBowlingAverage, 2)], ['Economy', stat(player.iplEconomy, 2)], ['Best', stat(player.iplBestBowling)], ['Catches', stat(player.iplCatches)], ['Stumpings', stat(player.iplStumpings)]];
  const compactRows = player.role === 'BOWLER' ? [bat[0], ...bowl.slice(0, 4), bat[1]]
    : player.role === 'ALL_ROUNDER' ? [bat[0], bat[1], bat[3], bowl[0], bowl[2], bowl[3]]
      : player.role === 'WICKETKEEPER' ? [bat[0], bat[1], bat[2], bat[3], bat[4], bowl[5]]
        : [bat[0], bat[1], bat[2], bat[3], bat[4], bat[5]];
  const rows = compact ? compactRows : [...bat, ...bowl];
  return (
    <div>
      <div className={`mb-2 flex items-center gap-1.5 text-[11px] font-medium ${player.statsVerified ? 'text-emerald-300' : 'text-amber-300/90'}`}>
        {player.statsVerified ? <ShieldCheck size={13} /> : <ShieldAlert size={13} />}
        {player.statsVerified
          ? `${player.statsReferenceSeason || 'IPL career'} · ${/cricsheet/i.test(player.statsSource || '') ? 'Cricsheet ball-by-ball data' : player.statsSource || 'verified source'}${player.statsLastUpdated ? ` · last match ${player.statsLastUpdated}` : ''}`
          : 'IPL statistics not available for this player'}
      </div>
      <div className={`grid ${compact ? 'grid-cols-3' : 'grid-cols-3 sm:grid-cols-6'} gap-2`}>
        {rows.map(([k, v]) => (
          <div key={k} className="rounded-lg bg-white/[0.03] px-2 py-1.5">
            <div className="text-[10px] uppercase tracking-wider text-slate-500">{k}</div>
            <div className="text-sm font-semibold tabular-nums text-slate-200">{v}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
