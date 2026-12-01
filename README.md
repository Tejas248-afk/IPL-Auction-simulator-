# IPL Auction Simulator

A full-stack IPL player-auction game. You own one of the ten franchises; nine AI auction managers with distinct bidding personalities run the others. The server runs the auction in real time (Socket.IO). It enforces every purse and squad rule, ranks all ten squads with a transparent scoring formula, and builds a best playing XI for each team.

- **Frontend:** React 18, Vite, Tailwind CSS, Redux Toolkit, React Router, Axios, Framer Motion, Lucide, Socket.IO client
- **Backend:** Node.js, Express, Socket.IO, Prisma ORM 7 (better-sqlite3 driver adapter), SQLite, JWT, bcrypt (bcryptjs), express-validator, express-rate-limit, helmet
- **Language:** JavaScript only (ES modules), no TypeScript

> Fan-made simulator, not affiliated with the IPL, BCCI or any franchise. The auction rules are custom game rules.

---

## 1. Requirements

- **Node.js 20.19+ or 22.12+** (needed by Prisma 7). Tested with Node 22.
- npm 10+
- No database server. SQLite is stored in a local file (`backend/prisma/dev.db`).

## 2. Quick start

```bash
cd ipl-auction-simulator
cp backend/.env.example backend/.env       # then edit JWT_SECRET and the admin credentials (see §4)
npm run setup                              # installs both apps, generates Prisma client, migrates + seeds the DB
npm run dev                                # backend on :4000, frontend on :5173
```

Open **http://localhost:5173**, create an account, pick a franchise and start an auction.

### Manual steps (same as `npm run setup`)

```bash
cd backend
npm install
npx prisma generate          # generate the Prisma client
npm run db:migrate           # apply prisma/migrations to the SQLite file
npm run db:seed              # 10 franchises, 233 real players, default config, optional admin
npm run dev                  # API + Socket.IO on http://localhost:4000

cd ../frontend
npm install
npm run dev                  # http://localhost:5173 (proxies /api and /socket.io to :4000)
```

### Production-style single server

```bash
npm run build                # builds frontend/dist
npm start                    # Express serves the API and the built frontend on :4000
```

## 3. Environment variables (`backend/.env`)

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `4000` | API / Socket.IO port |
| `NODE_ENV` | `development` | `production` refuses to start without a strong `JWT_SECRET` |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Allowed CORS origin(s), comma-separated |
| `DATABASE_URL` | `file:./prisma/dev.db` | SQLite file (relative to `backend/`) |
| `JWT_SECRET` | – | Long random string. Generate: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `JWT_EXPIRES_IN` | `7d` | Session length |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | empty | Default admin account (see below) |

The frontend needs no `.env` when you use the Vite proxy. See `frontend/.env.example` for a separate API host.

## 4. Admin setup

No admin password is hard-coded. Use either option:

1. Set `ADMIN_USERNAME` and `ADMIN_PASSWORD` (8+ characters) in `backend/.env` before `npm run db:seed`, **or**
2. Run `npm run create-admin -- <username> <password>` in `backend/` at any time. It creates the account or promotes an existing one.

Log in with that account and an **Admin** item appears in the navigation (`/admin`).

## 5. Database

- Schema: `backend/prisma/schema.prisma`. Migration: `backend/prisma/migrations/20261130000000_init/migration.sql`.
- `npm run db:migrate` applies migrations through better-sqlite3 and records them in the standard `_prisma_migrations` table, so it works offline. `npx prisma migrate deploy` works as well.
- Money is stored as **integer lakhs** (₹75 Cr = 7500) to avoid floating-point errors.
- To reset everything, delete `backend/prisma/dev.db` and run `npm run db:migrate && npm run db:seed`.
- Admins can download and restore backups from **Admin → Settings → Data management**. Every restore first writes a safety copy to `backend/data/backups/`.

## 6. Tests

```bash
cd backend && npm test        # 43 tests (node:test), about 1–2 min
```

- **Unit tests:** bid increments, purse reserve, overseas and Indian limits, role minimums, bid validation, AI valuation (determinism, limits, personalities, difficulty), Best XI constraints and ranking order.
- **Integration test:** uses a temporary SQLite file, a real HTTP server and Socket.IO. It covers registration and login validation, bcrypt hashing, team selection, auction creation with 1 human and 9 AI teams, human bids (valid and rejected), AI counter-bids, the countdown leading to a sale, live socket updates, consistency of purse deductions and squad updates, concurrent double-sale attempts (only one succeeds), save/resume after a runner restart, and a full auction run to completion. On completion it checks: every squad has exactly 20 players, purses never go negative, at most 8 overseas, at least 12 Indians, 200 unique players sold, rankings 1–10 saved, an XI generated for every team, manual XI validation, and access rules. It also covers admin RBAC, player editing, import with per-row errors, CSV export, config validation and database backup.

- **Season tests:** `tests/engine.test.js` (deterministic/resumable matches, cricket laws – overs, bowler quotas, no consecutive overs, runs add up – modes, rain, super overs, IPL two-group fixtures, NRR table, playoff bracket, awards) and `tests/season.test.js` (full season over HTTP + sockets: sponsor, XI validation, ball/over/innings/match controls, playoffs, awards, career, and a two-player head-to-head match where each manager controls only their own side).

`npm run simulate` (from the root) runs one complete AI-only auction instantly and prints spend and rankings, which is useful for tuning the AI.

## 7. How to play

1. **Register / log in** with a username and password.
2. **Choose a franchise**, then pick the AI difficulty (Easy / Medium / Hard), pace and countdown.
3. **Live auction:** press *Start auction*. Players come up one at a time, grouped as marquee, batters, all-rounders, wicketkeepers, fast bowlers, spinners and uncapped. You can bid the next increment, jump ahead, or enter a custom amount. Each new bid resets the countdown, and when it reaches zero the player is SOLD or UNSOLD.
   - Your **max bid** always keeps ₹0.20 Cr in reserve for each slot still to fill, and the server rejects anything above it.
   - *Pause/Resume*, *Fast/Normal* pace, *Autopilot* (an AI bids for you), *Simulate to end*, **Voice** commentary and sound effects are in the top bar.
   - If you close the page, the auction **auto-pauses** after a few seconds and you can resume it later from the dashboard.
4. When the main round ends and squads are still incomplete, unsold players return in an **accelerated round**. Any slots still empty after that are filled by a **supplementary allotment** at base price (or the ₹0.20 Cr reserve price if that is all a team can afford). These players are labelled in the squad and log.
5. **Results:** a podium with a trophy animation, the full ranking, leaderboards (most expensive, best value, highest spend, remaining purse, team strength), a per-team score breakdown with strengths, weaknesses and an explanation, and a **Best XI** that you can edit for your own team. Strength is re-scored live and rule violations are blocked.

## 7a. Multiplayer rooms

1. The host clicks **Create room** (top menu, dashboard or the Join room page), picks a franchise and creates the room (the *Multiplayer room* mode is preselected). The auction screen shows a 6-character **room code** with a *Copy invite* button.
2. Friends log in with their own accounts, open **Join room** (in the top menu or on the dashboard), enter the code (or open the invite link `/join/<CODE>`) and pick any free franchise. Each player controls one team. The AI runs the remaining franchises.
3. Players can join or leave until the host presses **Start auction**. After that the room is locked.
4. During the auction:
   - Every player bids for their own team and has their own Autopilot.
   - Only the host can Start, Pause/Resume, change the pace or *Simulate to end*.
   - Bids from other players show their name in the team list, bid history and commentary.
   - The auction auto-pauses only when nobody is left in the room.
5. Afterwards each player sees their own squad, ranking and Best XI, and can edit only their own XI.

**Playing on different devices:**
- **Same Wi-Fi / LAN:** run in production mode with `npm run build && npm start`. The backend prints `On your network: http://192.168.x.x:4000`, and friends open that address. In dev mode (`npm run dev`) the app is only reachable on your own machine.
- **Over the internet:** expose port 4000 with a tunnel such as `cloudflared tunnel --url http://localhost:4000` or `ngrok http 4000`, and share that URL.

## 7b. Live commentary (Hindi / English)

- Commentary is generated in your browser for every event the moment it happens: lot intro (with real IPL stats), each bid, "एक बार… दो बार…" during the countdown, and SOLD/UNSOLD. It uses the language toggle in the commentary panel and defaults to **हिंदी**.
- Hindi amounts are spoken like a commentator says them: सवा 2 करोड़, ढाई करोड़, पौने 3 करोड़, साढ़े 7. During rapid bidding the lines get shorter ("साढ़े 7… पंजाब!"), bidding wars name both teams, and big jumps and 15 Cr+ bids get excited calls.
- **Voice:** use the browser's built-in speech engine. For the most natural Hindi voice use **Microsoft Edge** (it includes "Swara (Natural)") or **Chrome** ("Google हिन्दी"). If no Hindi voice is installed, the app shows a notice and keeps Hindi commentary as text, or you can switch to English.
- **Staying in sync:** a line that is already being spoken always finishes, and the next line is always the *latest* bid, never a stale one. SOLD/UNSOLD interrupt immediately, so speech never lags behind the action.

## 7c. Season mode (after the auction)

The auction is unchanged. When it is complete, open **Season** (on the dashboard row, the results page or the auction sub-menu) and start a season with the final squads.

- **Format (IPL style):** 10 teams in two groups of five; each team plays 14 league games (same-group teams twice, its counterpart twice, the other four once), 7 at home, 70 league matches. Points: 2 for a win and 1 for a no result. The table is ordered by points, then **net run rate** (a side bowled out counts its full overs). The top four go to **Qualifier 1, Eliminator, Qualifier 2 and the Final**.
- **Match engine (ball by ball):** each delivery's outcome probabilities (0, 1, 2, 3, 4, 6, wicket, wide, no-ball) come from the batter's and bowler's **real IPL ball-by-ball record for that phase** (powerplay, middle overs, death) from Cricsheet, combined with the odds-ratio method and blended with league averages when a player has little data. They are adjusted by your tactics, pitch, weather, venue (real run/wicket factors per home ground), form and facilities. It is calibrated against real IPL 2023–26 averages: the simulated first innings averages about 188 against a real 188.5, with similar fours, sixes, wickets and chase-win rate (`node scripts/calibrate-engine.js 1500` prints the comparison).
- **Your decisions:**
  - **Batting:** Defend / Normal / Attack / Loft, for the whole over or just the next ball.
  - **Bowling:** choose the bowler at the start of every over (max 4 overs each, never two overs in a row) and the plan Defend / Normal / Attack.
  - **Toss:** bat or bowl. Dew and rain favour chasing; dry pitches favour batting first.
  - The opposition AI's current plan is shown to you.
- **Pace:** *Next ball*, *Play over*, *Sim innings* (the AI captain decides for both sides), *Sim match*, or *Quick sim* for an instant result. On the hub, *Sim to my match* plays all AI-vs-AI games up to your next fixture.
- **Presentation:** a 2D top-down field animates every ball (gaps, boundaries, sixes over the rope, stumps flying), with a live scoreboard (CRR, RRR, partnership, free hit), full scorecard (dismissals, extras, FOW, bowling figures), and **Hindi/English ball-by-ball commentary with voice**.
- **Conditions:** pitch (flat, green, dusty, slow, balanced; it depends on the home ground) and weather (sunny, overcast swing, dew, rain). Rain can shorten a match before it starts (5–17 overs a side) or wash it out (no result, 1 point each). This is a simplified model, **not real DLS**. Ties go to a **Super Over**, repeated if needed.
- **Squad management:** pick your XI and batting order (max 4 overseas, a keeper required). **Form** rises and falls with performances; **injuries** (more likely for pace bowlers, fewer with a better training academy) rule players out for 1–3 matches.
- **Awards:** Orange Cap, Purple Cap, MVP (impact points), Player of the Season, Emerging Player (uncapped), Most Sixes, Best Buy of the Auction (points per crore), Flop of the Season (₹8 Cr+ buys) and Team of the Season. Each match has a Player of the Match.
- **Career (carries over between seasons):** coins (wins, sponsor money, home gate, playoffs, title, awards), XP and manager levels, reputation, a sponsor deal each season (safe / balanced / bold goals), and upgrades for the **Training Academy** (better skill and fewer injuries) and **Home Stadium** (bigger home advantage and more gate money).
- **Multiplayer:** everyone in the room manages their own franchise. When two humans meet it is a **head-to-head** match: the bowling manager must pick a bowler before the over starts, each side sets only its own tactics, and both screens update ball by ball over the socket. Only the host can start the season, simulate AI matches, or force-simulate a head-to-head game.

## 8. Default game rules (custom, editable in Admin → Settings)

| Rule | Default |
|---|---|
| Teams | 10 (1 human, 9 AI) |
| Purse | ₹75 Cr per team |
| Squad size | exactly 20 (200 slots in total) |
| Overseas | max 8 per squad (max 4 in a playing XI) |
| Indian players | min 12 per squad |
| Role minimums | 5 batters, 5 bowlers, 2 all-rounders, 1 wicketkeeper |
| Increments | +₹0.10 Cr below ₹1 Cr · +₹0.25 Cr to ₹5 Cr · +₹0.50 Cr to ₹10 Cr · +₹1 Cr above |
| Countdown | 8 s after the last bid (configurable per auction) |
| Ranking weights | Batting 25 · Bowling 25 · All-rounders 15 · Wicketkeeping 10 · Form 10 · Balance 10 · Bench 5 |

The server rejects any configuration that cannot produce complete squads from the current player pool.

## 9. Player data and statistics

- The pool has **233 real cricketers** (143 Indian, 90 overseas). Name, country, role and batting/bowling style come from general public knowledge. **Capped status may be out of date, so verify it before relying on it.**
- **IPL career statistics (2008–2026) are real.** They were computed from **Cricsheet** ball-by-ball data for all 1,243 IPL matches up to 31 May 2026 (last match in the dataset), using `backend/scripts/cricsheet-stats.py`, with super overs excluded. Fields: matches, runs, average, strike rate, highest score, 100s/50s, wickets, bowling average, economy, best bowling, catches and stumpings. They were spot-checked against well-known totals (e.g. Kohli 8,661 runs and Dhoni 5,439 runs to the end of 2025). Data: [cricsheet.org](https://cricsheet.org), licensed under the **Open Data Commons Attribution License (ODC-BY 1.0)**. Keep this attribution if you redistribute the app.
- Three pool players (Harnoor Singh, Swastik Chikara, Gudakesh Motie) have **no IPL appearances** in the data and show 0 matches.
- **Recent form** comes from each player's actual IPL 2026 season (e.g. "IPL 2026: 16 matches · 675 runs @ SR 165.8"). A transparent form rating (0–100, based on runs per innings and strike rate, or wickets per four overs and economy) feeds the AI valuations and the 10% "Recent form" ranking component. Players who didn't play in 2026, or played too little, get no form rating.
- **Game ratings** (batting, bowling, keeping, fielding: 0–100) are still **editorial estimates** used by the game engine, labelled as such everywhere and editable by admins.
- **Refreshing the stats after a new season:** download `ipl_json.zip` from cricsheet.org and unzip it. Then, in `backend/`, run `python3 scripts/cricsheet-stats.py <unzipped folder> data/cricsheet-stats.json`, then `node scripts/build-player-stats.mjs data/cricsheet-stats.json`, then `npm run db:seed`. Name mapping lives in `data/cricsheet-map.json` (full name → Cricsheet registry id), so add an entry there for any new player.
- You can still import or override any field via **Admin → Players → Import CSV/JSON**.
- Official team logos and player photos are not bundled because of trademark and image rights. Admins can set `logoUrl` and `imageUrl` for images they are licensed to use.

## 10. Known limitations

- **Upgrading an existing install:** run `npm run generate && npm run db:migrate` in `backend/`. The migrations keep all existing auctions, squads and bids; the season migration only adds new tables.
- **Season simulation is a game model.** Outcomes come from real per-phase ball-by-ball rates, but fielding, partnerships, matchups by bowling style and true DLS are simplified. Sponsors are fictional.
- **One server process.** Live auction state is held in memory per auction and persisted to SQLite on every bid and sale. Running several backend instances behind a load balancer is not supported.
- **The migration SQL was written by hand.** The Prisma schema engine could not be downloaded in the environment where this was built. The SQL follows Prisma's SQLite output and is exercised by the test suite through the generated client. If you change the schema, run `npx prisma migrate dev` on your machine to generate future migrations.
- **`bcryptjs` instead of the native `bcrypt` package.** It is the same bcrypt algorithm (cost 12) in pure JavaScript, which avoids native build tools.
- **Commentary and ranking explanations are template-based.** No external LLM is used, and scores always come from the JavaScript scoring engine. **Voice commentary** uses the browser's built-in speech engine (Web Speech API), so the voice depends on your OS and browser; Chrome and Edge on Windows include Indian-English voices. Toggle it with the **Voice** button in the auction room.
- **Squad scores are close together** (usually 75–82). Every AI drafts sensibly and spends nearly its whole purse. The ranking is still deterministic and fully explained.
- **No automated frontend tests.** The UI was checked with a scripted headless-Chrome walkthrough of every page (no console errors), not with a test suite that ships in the repo.
- **Restore rules:** restoring a backup replaces all data and signs everyone out of live auctions. A backup that contains no admin account is refused.

## 11. Project structure

```
ipl-auction-simulator/
├── backend/
│   ├── prisma/            schema.prisma, migrations/, seed.js
│   ├── data/              teams.js, players.js (sample pool), sample-import.csv
│   ├── scripts/           migrate.js, create-admin.js, simulate.js
│   ├── src/
│   │   ├── config/        env, Prisma client, game defaults
│   │   ├── auction/       rules.js (pure rules), auctionService.js (transactions), auctionRunner.js (live engine)
│   │   ├── ai/            aiManager.js (valuation + bidding), commentary.js
│   │   ├── rankings/      squadScoring.js (ranking formula + Best XI)
│   │   ├── controllers/ routes/ middleware/ socket/ utils/
│   │   ├── app.js         Express app
│   │   └── server.js      HTTP + Socket.IO entry
│   └── tests/             unit + integration tests
├── frontend/
│   └── src/  pages/ (18 screens) components/ layouts/ features/ redux/ services/ hooks/ utils/
├── scripts/dev.js         runs backend + frontend together
├── README.md · PROJECT_CONTEXT.md · PROGRESS.md
```
#   I P L - A u c t i o n - s i m u l a t o r -  
 