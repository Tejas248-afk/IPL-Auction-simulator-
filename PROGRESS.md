# Progress

Status: **feature-complete v1.0**. This file records what was built and how each part was verified.

## Built

- [x] Auth: register/login, bcrypt hashing, JWT, persistent login, logout, protected routes, auth rate limiting
- [x] 10 franchises; select one per auction; any number of auction sessions per user
- [x] Real-player sample pool (233 players), CSV/JSON import, JSON/CSV export
- [x] Category-ordered lots; admin category order plus per-player auction order
- [x] Server-run auction engine: countdown, reset on bid, sold/unsold, accelerated round, supplementary allotment, pause/resume, speed, autopilot, simulate-to-end
- [x] Nine AI managers with distinct personalities; Easy/Medium/Hard
- [x] Budget reserve, overseas/Indian/role constraints enforced server-side; atomic sale transactions
- [x] Live UI: top bar, player card, current bid, bidder, SOLD/UNSOLD animations, team panel, bid controls, bid history, commentary, sounds with mute
- [x] Squad dashboards with charts and filters; all-teams view; team comparison; player comparison
- [x] Post-auction rankings (configurable weights) saved to SQLite with breakdowns, strengths, weaknesses and explanations
- [x] Best XI generator; editable XI for the human team with live re-scoring
- [x] Results: podium and trophy animation, leaderboards
- [x] Auction history and per-auction log (lots, bids, events)
- [x] Admin: dashboard, player CRUD, import/export, franchise editing, config (purse, squad, limits, increments, countdown, difficulty, weights, order), backup/restore, logs, RBAC

- [x] Multiplayer rooms: room code, join/leave before start, one franchise per player, host-only controls, per-player bidding and autopilot, LAN address printed on start
- [x] Real-time Hindi/English commentary engine with Hindi money words and a latest-wins speech scheduler
- [x] "Create room" entry points (nav, dashboard, Join room page) with multiplayer preselected
- [x] Season mode: Cricsheet-profiled ball-by-ball engine (calibrated), IPL two-group fixtures, NRR table, playoffs, super overs, rain/no result, pitch & weather
- [x] Match centre: per-ball / per-over / innings / match controls, batting & bowling modes, bowler selection, toss, 2D animated field, scorecard, Hindi/English commentary + voice
- [x] Form, injuries, XI selection, awards, manager career (coins, XP levels, reputation, sponsors, training & stadium upgrades)
- [x] Multiplayer seasons with head-to-head matches over sockets

## Verified in the build environment

- `npm test` in backend: **43/43 passing** (unit, auction integration, multiplayer, match engine, full season, head-to-head season match).
- Engine calibration (1,500 matches): 1st innings 187.9 (real 188.5), 2nd 173.1 (174.4), wickets 6.5 (6.3), fours 16.2 (15.4), sixes 9.2 (8.8), chase wins 49% (53%).
- Headless-Chrome walkthroughs: full single-player season (sponsor, sim to my match, toss, ball/over/innings/match, scorecard, sim season, awards, career) and a two-browser head-to-head match (bowler-pick gating, live socket updates). No page errors.
- `scripts/simulate.js` at Easy, Medium and Hard: all ten squads finish with exactly 20 players, no duplicate purchases, no negative purses.
- Scripted headless-Chrome walkthrough of every page: register, team select, config, live auction with a human bid and an AI bidding war, sold overlay, my squad, simulate to end, results, rankings, Best XI edit (an invalid 5-overseas XI was correctly blocked), all teams plus compare, log, player database plus compare, player detail, dashboard, non-admin redirect from /admin, admin dashboard, player edit, settings save, franchises, data management, mobile layout. **Zero console errors.**

## Ideas for later

- Import a licensed, verified IPL statistics dataset and derive ratings from it
- Retained players and right-to-match cards
- Frontend unit tests (Vitest + Testing Library)
