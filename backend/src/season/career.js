// Manager career: coins, XP/levels, reputation, facility upgrades and sponsor deals. Pure rules.

export const LEVELS = [0, 300, 800, 1500, 2500, 4000, 6000, 8500, 12000, 16000]; // XP needed for level 1..10
export const levelOf = (xp) => { let l = 1; LEVELS.forEach((need, i) => { if (xp >= need) l = i + 1; }); return l; };
export const LEVEL_TITLES = ['Rookie Manager', 'Club Manager', 'Rising Strategist', 'Tactician', 'Respected Coach', 'Master Tactician', 'Franchise Icon', 'Elite Mastermind', 'Legend', 'Hall of Famer'];

export const MAX_FACILITY = 5;
/** Coins to buy the next level; also requires a minimum manager level. */
export const upgradeCost = (level) => [600, 1200, 2200, 3600, 5500][level] ?? null;
export const upgradeMinManagerLevel = (level) => [1, 2, 3, 5, 7][level] ?? 99;
export const FACILITIES = {
  training: { label: 'Training Academy', effect: '+2.5% boundary hitting & bowling penetration per level, fewer injuries' },
  stadium: { label: 'Home Stadium', effect: 'Bigger home advantage and +40 coins per home match per level' },
};

export const REWARDS = { win: 200, loss: 60, noResult: 100, homeGatePerLevel: 40, playoffs: 800, finalist: 1200, champion: 3000, award: 300 };
export const XP = { win: 60, loss: 20, noResult: 30, playoffs: 250, champion: 800, award: 100 };
export const REP = { win: 3, loss: -1, playoffs: 10, champion: 30 };

/** Sponsor offers for a new season – the manager picks one. Larger guarantees ask for more. */
export function sponsorOffers(level) {
  const k = 1 + (level - 1) * 0.12;
  return [
    { id: 'SAFE', name: 'Steady Fintech', perMatch: Math.round(80 * k), goal: { type: 'WINS', target: 5 }, bonus: Math.round(800 * k), desc: 'Small guaranteed payout, easy target' },
    { id: 'BALANCED', name: 'Velocity Motors', perMatch: Math.round(50 * k), goal: { type: 'PLAYOFFS' }, bonus: Math.round(2200 * k), desc: 'Bonus if you reach the playoffs' },
    { id: 'BOLD', name: 'Skyline Beverages', perMatch: Math.round(25 * k), goal: { type: 'TITLE' }, bonus: Math.round(6000 * k), desc: 'Huge bonus only if you win the title' },
  ];
}
export function sponsorGoalMet(sponsor, { wins, reachedPlayoffs, champion }) {
  if (!sponsor) return false;
  if (sponsor.goal.type === 'WINS') return wins >= sponsor.goal.target;
  if (sponsor.goal.type === 'PLAYOFFS') return reachedPlayoffs;
  return champion;
}

/** Fantasy-style impact points used for MVP, Player of the Match and form. */
export function impactPoints(s) {
  let p = s.runs + s.fours + s.sixes * 2;
  if (s.runs >= 100) p += 16; else if (s.runs >= 50) p += 8; else if (s.runs >= 30) p += 4;
  if (s.batted && s.out && s.runs === 0) p -= 2;
  if (s.balls >= 10) { const sr = (s.runs / s.balls) * 100; if (sr >= 170) p += 6; else if (sr >= 150) p += 4; else if (sr < 100) p -= 4; }
  p += s.wickets * 25 + s.dots * 1 + s.maidens * 12;
  if (s.wickets >= 5) p += 16; else if (s.wickets >= 4) p += 8; else if (s.wickets >= 3) p += 4;
  if (s.bowlBalls >= 12) { const eco = (s.runsConceded / s.bowlBalls) * 6; if (eco <= 6) p += 6; else if (eco <= 7.5) p += 2; else if (eco >= 11) p -= 6; else if (eco >= 10) p -= 4; }
  p += s.catches * 8 + s.stumpings * 12 + s.runOuts * 8;
  return p;
}

/** New form value (0.88 – 1.12) from the old form and this match's impact points. */
export function nextForm(old, points, played) {
  if (!played) return 1 + (old - 1) * 0.85;
  const target = 1 + Math.max(-0.12, Math.min(0.12, (points - 30) / 400));
  return Math.round((old * 0.65 + target * 0.35) * 1000) / 1000;
}

export const INJURIES = ['hamstring strain', 'side strain', 'finger injury', 'ankle twist', 'back spasm', 'groin strain'];
