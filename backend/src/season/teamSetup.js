// Turns an auction squad into a match side (XI in batting order, captain, keeper) and loads the
// Cricsheet-derived profile data once per process.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateBestXI, battingOrder } from '../rankings/squadScoring.js';

const here = path.dirname(fileURLToPath(import.meta.url));
let cached = null;
/** data/player-profiles.json (built by scripts/cricsheet-profiles.py). Falls back to a neutral league table. */
export function loadProfilesData() {
  if (cached) return cached;
  const file = path.resolve(here, '../../data/player-profiles.json');
  try {
    cached = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    console.warn('[season] data/player-profiles.json missing – match engine will use rating-only profiles');
    const lg = { b: 1000, 0: 470, 1: 270, 2: 43, 3: 4, 4: 160, 6: 50, w: 50, wd: 35, nb: 4, ro: 2 };
    cached = { league: { pp: lg, mid: lg, death: lg }, venues: {}, players: {}, calibration: null };
  }
  return cached;
}

/**
 * squad: Player rows of one AuctionTeam. savedXI: optional { playerIds (batting order), captainId }.
 * Returns { xi: [ids], captainId, keeperId }.
 */
export function buildSide(squad, savedXI) {
  let xiPlayers;
  let captainId;
  if (savedXI?.playerIds?.length === 11) {
    const byId = new Map(squad.map((p) => [p.id, p]));
    xiPlayers = savedXI.playerIds.map((id) => byId.get(id)).filter(Boolean);
    captainId = savedXI.captainId;
  }
  if (!xiPlayers || xiPlayers.length !== 11) {
    const best = generateBestXI(squad);
    xiPlayers = best.xi; captainId = best.captainId;
  }
  // Pad very small squads (should not happen after the auction, but keeps the engine safe)
  if (xiPlayers.length < 11) xiPlayers = battingOrder(squad.slice(0, 11));
  const keeper = xiPlayers.find((p) => p.role === 'WICKETKEEPER') || xiPlayers[0];
  return { xi: xiPlayers.map((p) => p.id), captainId: captainId ?? xiPlayers[0]?.id, keeperId: keeper?.id };
}
