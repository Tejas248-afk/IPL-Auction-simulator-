-- Season mode: league + playoffs, ball-by-ball matches, player match stats, form/injuries, manager career.
CREATE TABLE "Season" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "auctionId" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'LEAGUE',
    "seed" INTEGER NOT NULL,
    "nextMatchNo" INTEGER NOT NULL DEFAULT 1,
    "championTeamId" INTEGER,
    "runnerUpTeamId" INTEGER,
    "awards" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Season_auctionId_fkey" FOREIGN KEY ("auctionId") REFERENCES "Auction" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "Season_auctionId_idx" ON "Season"("auctionId");

CREATE TABLE "SeasonTeam" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "seasonId" INTEGER NOT NULL,
    "auctionTeamId" INTEGER NOT NULL,
    "group" TEXT NOT NULL DEFAULT 'A',
    "played" INTEGER NOT NULL DEFAULT 0,
    "won" INTEGER NOT NULL DEFAULT 0,
    "lost" INTEGER NOT NULL DEFAULT 0,
    "noResult" INTEGER NOT NULL DEFAULT 0,
    "points" INTEGER NOT NULL DEFAULT 0,
    "runsFor" INTEGER NOT NULL DEFAULT 0,
    "ballsFor" INTEGER NOT NULL DEFAULT 0,
    "runsAgainst" INTEGER NOT NULL DEFAULT 0,
    "ballsAgainst" INTEGER NOT NULL DEFAULT 0,
    "form" TEXT NOT NULL DEFAULT '',
    "sponsor" TEXT,
    "coinsEarned" INTEGER NOT NULL DEFAULT 0,
    "xiJson" TEXT,
    "finish" TEXT,
    CONSTRAINT "SeasonTeam_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "SeasonTeam_seasonId_auctionTeamId_key" ON "SeasonTeam"("seasonId", "auctionTeamId");

CREATE TABLE "Fixture" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "seasonId" INTEGER NOT NULL,
    "matchNo" INTEGER NOT NULL,
    "stage" TEXT NOT NULL DEFAULT 'LEAGUE',
    "homeTeamId" INTEGER NOT NULL,
    "awayTeamId" INTEGER NOT NULL,
    "venueCode" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "state" TEXT,
    "summary" TEXT,
    "winnerTeamId" INTEGER,
    "resultText" TEXT,
    "isNoResult" BOOLEAN NOT NULL DEFAULT false,
    "potmId" INTEGER,
    "homeRuns" INTEGER,
    "homeWkts" INTEGER,
    "homeBalls" INTEGER,
    "awayRuns" INTEGER,
    "awayWkts" INTEGER,
    "awayBalls" INTEGER,
    "playedAt" DATETIME,
    CONSTRAINT "Fixture_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Fixture_seasonId_matchNo_key" ON "Fixture"("seasonId", "matchNo");
CREATE INDEX "Fixture_seasonId_status_idx" ON "Fixture"("seasonId", "status");

CREATE TABLE "PlayerMatchStat" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "seasonId" INTEGER NOT NULL,
    "fixtureId" INTEGER NOT NULL,
    "playerId" INTEGER NOT NULL,
    "auctionTeamId" INTEGER NOT NULL,
    "batted" BOOLEAN NOT NULL DEFAULT false,
    "runs" INTEGER NOT NULL DEFAULT 0,
    "balls" INTEGER NOT NULL DEFAULT 0,
    "fours" INTEGER NOT NULL DEFAULT 0,
    "sixes" INTEGER NOT NULL DEFAULT 0,
    "out" BOOLEAN NOT NULL DEFAULT false,
    "bowlBalls" INTEGER NOT NULL DEFAULT 0,
    "runsConceded" INTEGER NOT NULL DEFAULT 0,
    "wickets" INTEGER NOT NULL DEFAULT 0,
    "dots" INTEGER NOT NULL DEFAULT 0,
    "maidens" INTEGER NOT NULL DEFAULT 0,
    "catches" INTEGER NOT NULL DEFAULT 0,
    "stumpings" INTEGER NOT NULL DEFAULT 0,
    "runOuts" INTEGER NOT NULL DEFAULT 0,
    "points" REAL NOT NULL DEFAULT 0,
    CONSTRAINT "PlayerMatchStat_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PlayerMatchStat_fixtureId_fkey" FOREIGN KEY ("fixtureId") REFERENCES "Fixture" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "PlayerMatchStat_seasonId_playerId_idx" ON "PlayerMatchStat"("seasonId", "playerId");
CREATE INDEX "PlayerMatchStat_fixtureId_idx" ON "PlayerMatchStat"("fixtureId");

CREATE TABLE "SeasonPlayer" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "seasonId" INTEGER NOT NULL,
    "playerId" INTEGER NOT NULL,
    "auctionTeamId" INTEGER NOT NULL,
    "form" REAL NOT NULL DEFAULT 1,
    "injuredFor" INTEGER NOT NULL DEFAULT 0,
    "injury" TEXT,
    CONSTRAINT "SeasonPlayer_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "SeasonPlayer_seasonId_playerId_key" ON "SeasonPlayer"("seasonId", "playerId");

CREATE TABLE "ManagerCareer" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER NOT NULL,
    "coins" INTEGER NOT NULL DEFAULT 1000,
    "xp" INTEGER NOT NULL DEFAULT 0,
    "reputation" INTEGER NOT NULL DEFAULT 0,
    "trainingLevel" INTEGER NOT NULL DEFAULT 0,
    "stadiumLevel" INTEGER NOT NULL DEFAULT 0,
    "matches" INTEGER NOT NULL DEFAULT 0,
    "wins" INTEGER NOT NULL DEFAULT 0,
    "seasons" INTEGER NOT NULL DEFAULT 0,
    "titles" INTEGER NOT NULL DEFAULT 0,
    "playoffs" INTEGER NOT NULL DEFAULT 0,
    "history" TEXT NOT NULL DEFAULT '[]',
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ManagerCareer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ManagerCareer_userId_key" ON "ManagerCareer"("userId");
