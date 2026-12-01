// End-of-season awards from aggregated PlayerMatchStat rows. Pure.

/**
 * agg: [{ playerId, auctionTeamId, matches, runs, balls, fours, sixes, outs, hs, bowlBalls, runsConceded, wickets, catches, points }]
 * players: id → Player; prices: playerId → price (lakhs)
 */
export function computeAwards(agg, players, prices) {
  const P = (id) => players[id];
  const by = (arr, f) => [...arr].sort(f)[0] || null;
  const withName = (r, extra = {}) => r && { playerId: r.playerId, name: P(r.playerId)?.fullName, auctionTeamId: r.auctionTeamId, ...extra };
  const econ = (r) => (r.bowlBalls ? (r.runsConceded / r.bowlBalls) * 6 : 99);

  const orange = by(agg, (a, b) => b.runs - a.runs || (b.runs / Math.max(1, b.balls)) - (a.runs / Math.max(1, a.balls)));
  const purple = by(agg, (a, b) => b.wickets - a.wickets || econ(a) - econ(b));
  const mvp = by(agg, (a, b) => b.points - a.points);
  const emergingPool = agg.filter((r) => P(r.playerId)?.isUncapped);
  const emerging = by(emergingPool, (a, b) => b.points - a.points);
  const sixes = by(agg, (a, b) => b.sixes - a.sixes);
  const regulars = agg.filter((r) => r.matches >= 5);
  const valueOf = (r) => r.points / Math.max(0.2, (prices[r.playerId] || 20) / 100); // points per crore
  const bestBuy = by(regulars, (a, b) => valueOf(b) - valueOf(a));
  const expensive = agg.filter((r) => (prices[r.playerId] || 0) >= 800); // ₹8 Cr+
  const flop = by(expensive, (a, b) => (a.points / Math.max(1, a.matches)) / (prices[a.playerId] / 100) - (b.points / Math.max(1, b.matches)) / (prices[b.playerId] / 100));
  const pots = by(agg.filter((r) => r.matches >= 7), (a, b) => b.points / b.matches - a.points / a.matches);

  return {
    orangeCap: withName(orange, { value: orange?.runs, detail: orange && `${orange.runs} runs, SR ${((orange.runs / Math.max(1, orange.balls)) * 100).toFixed(1)}` }),
    purpleCap: withName(purple, { value: purple?.wickets, detail: purple && `${purple.wickets} wkts, econ ${econ(purple).toFixed(2)}` }),
    mvp: withName(mvp, { value: Math.round(mvp?.points || 0), detail: mvp && `${Math.round(mvp.points)} impact points` }),
    emerging: withName(emerging, { value: Math.round(emerging?.points || 0), detail: emerging && `${emerging.runs} runs, ${emerging.wickets} wkts (uncapped)` }),
    mostSixes: withName(sixes, { value: sixes?.sixes, detail: sixes && `${sixes.sixes} sixes` }),
    bestBuy: withName(bestBuy, { value: prices[bestBuy?.playerId], detail: bestBuy && `${Math.round(valueOf(bestBuy))} pts per ₹1 Cr` }),
    flop: withName(flop, { value: prices[flop?.playerId], detail: flop && `${Math.round(flop.points / Math.max(1, flop.matches))} pts/match for ₹${(prices[flop.playerId] / 100).toFixed(2)} Cr` }),
    playerOfSeason: withName(pots, { value: pots && Math.round(pots.points / pots.matches), detail: pots && `${(pots.points / pots.matches).toFixed(1)} pts/match over ${pots.matches} matches` }),
    teamOfSeason: teamOfSeason(agg, players),
  };
}

/** Best XI of the season by impact points: max 4 overseas, at least 1 keeper and 5 bowling options. */
export function teamOfSeason(agg, players) {
  const rows = [...agg].filter((r) => r.matches >= 4).sort((a, b) => b.points - a.points);
  const xi = []; let os = 0;
  const keeper = rows.find((r) => players[r.playerId]?.role === 'WICKETKEEPER');
  const add = (r) => { if (!r || xi.includes(r)) return false; const ov = players[r.playerId]?.isOverseas; if (ov && os >= 4) return false; xi.push(r); if (ov) os++; return true; };
  if (keeper) add(keeper);
  const bowlers = rows.filter((r) => r.bowlBalls >= 60);
  for (const r of bowlers) { if (xi.filter((x) => x.bowlBalls >= 60).length >= 5) break; add(r); }
  for (const r of rows) { if (xi.length >= 11) break; add(r); }
  return xi.slice(0, 11).map((r) => ({ playerId: r.playerId, name: players[r.playerId]?.fullName, role: players[r.playerId]?.role, auctionTeamId: r.auctionTeamId, points: Math.round(r.points) }));
}
