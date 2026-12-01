# Project context

Background for anyone who maintains this codebase.

## Architecture

- **The server owns the auction state.** `AuctionRunner` (backend/src/auction/auctionRunner.js) holds the live lot, countdown and AI timing for each auction. Every mutation (bid, sale, pause) goes through a promise queue, so operations on one auction never interleave. Each change is written to SQLite and broadcast to the `auction:<id>` Socket.IO room as a full snapshot (`auction:state`), plus small `auction:event` messages that drive sounds and animations.
- **Clients only send intents.** A bid request carries at most an amount. The server recomputes the minimum next bid, the maximum allowed bid (purse minus the reserve for remaining slots), squad legality (size, overseas limit, Indian minimum, role minimums) and whether the bidder already holds the highest bid.
- **Atomic sales.** `completeSale` runs in one Prisma transaction. It claims the lot with `updateMany … where status = PENDING` (count must be 1), re-reads the team row, re-validates purse, size and overseas limit, then writes the purse and counters together with the SquadPlayer row. A unique index on (auctionId, playerId) also blocks double sales at the database level.
- **Resume.** All state is in relational tables: Auction (current lot, bid and bidder), AuctionPlayer (lot status), AuctionTeam (purse and counters), SquadPlayer and Bid. On server start, auctions marked RUNNING become PAUSED. A runner reloads itself from the database the first time anyone requests that auction.

## Money

Integer **lakhs** everywhere (100 lakhs = ₹1 Cr). The UI formats with `formatCr`.

## AI managers (backend/src/ai/aiManager.js)

`evaluatePlayer` returns a maximum willingness to pay, built from:

1. A market value curve from the overall game rating, adjusted by form when form data exists.
2. Role need against a target composition (6 batters, 2 wicketkeepers, 5 all-rounders, 7 bowlers, 6 pace, 3 spin), weighted by difficulty planning.
3. Personality multipliers: star, experience, youth, all-rounder, batting, bowling, power-hitting, pace, spin.
4. Pressure on overseas and Indian slots.
5. Scarcity of comparable players still in the pool (expected future availability).
6. Purse health per remaining slot.
7. Urgency when the pool of players the team can legally buy runs short.
8. Aggression, difficulty budget factor, and seeded noise (deterministic per auction, team and player).
9. Budget discipline: a cap on the share of free purse one player may take.

The result is clamped to `maxAllowedBid`. `chooseAiBid` picks among AIs whose willingness covers the next bid, weighted by headroom, aggression and value-seeking. Only bid timing is truly random.

## Rankings (backend/src/rankings/squadScoring.js)

- **Best XI:** exhaustive search over the top 18 squad players (18C11). Constraints: at most 4 overseas, at least 1 wicketkeeper, at least 5 bowling options (bowling rating 55+), at least 6 batters (batting rating 60+). XI strength = 44% batting (top 7 weighted) + 44% bowling (top 6 weighted) + keeper + fielding + pace/spin mix.
- **Category scores (0–100):** batting (XI batting plus top, middle and finishing coverage), bowling (XI attack, pace and spin quality, depth), all-rounders (top 3), wicketkeeping (first and backup keeper), form (verified form only, otherwise a neutral 50 for everyone), balance (role minimums, ideal composition, over-stacking, bench cover, left-arm option, Indian core quality, overseas use in the XI), bench (top 5 non-XI players).
- **Overall** = weighted sum using the configurable weights. Strengths and weaknesses compare each team with the league average; the explanation is a template filled from those numbers.

## Data policy

Real player names only. Statistics columns are nullable and stay NULL unless verified data is imported. Game ratings are editorial and labelled. See README §9.

## Season mode (backend/src/season/)

- **matchEngine.js** is pure and deterministic. The whole match (including the seeded `rng.js` state) is a JSON object, so it is stored on `Fixture.state` after every action and resumes exactly, even after a restart. `bowlBall(state, ctx, { auto })` plays one delivery. `auto: true` lets the AI captain decide for human sides too (used by Sim innings / Sim match). `playOver`, `playInnings` and `simulateMatch` wrap it. `matchView` builds the public view.
- **Ball model:** per-phase (pp 0–5, mid 6–14, death 15–19) counts for each player come from `data/player-profiles.json`, built by `scripts/cricsheet-profiles.py` from Cricsheet IPL ball-by-ball data. 2022+ seasons get weight 1 and older seasons 0.35. Counts are shrunk to the league average with 120 pseudo-balls, and players without data fall back to their game ratings. Batter and bowler are combined with the odds ratio `q = p_bat · p_bowl / p_league`, then multiplied by mode, pitch, weather, venue, form and facility factors. Global `CALIBRATION` multipliers are tuned with `scripts/calibrate-engine.js`.
- **seasonService.js** serialises all work per season (promise lock):
  - Creates the season: 70 two-group fixtures (`fixtures.js`), SeasonTeam rows and SeasonPlayer rows (form, injuries).
  - Runs matches and finalises them in one transaction: PlayerMatchStat, the points table with NRR balls, form and injuries, coins/XP for human managers, `nextMatchNo`.
  - Then `progressSeason` creates the playoff fixtures and finally runs `completeSeason`, which handles awards (`awards.js`), finishes, career rewards and history.
- **Fixtures are played strictly in order** (`Season.nextMatchNo`). AI-vs-AI games are simulated by `advance`. A fixture involving a human waits for that manager, or the host can quick-sim it.
- **Permissions:** managers act only for their own side (toss, batting mode, bowling). In head-to-head games the over cannot start until the bowling manager has picked a bowler, and only the host can force a simulation. Socket room `season:<id>` receives `season:match` (view + compact ball events + `by`) and `season:update`.
- **Career** (`ManagerCareer`, one per user) carries over between seasons. Rules are in `career.js`.
