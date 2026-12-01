-- CreateTable
CREATE TABLE "User" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "username" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'USER',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Admin" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER NOT NULL,
    "permissions" TEXT NOT NULL DEFAULT 'ALL',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Admin_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Team" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "shortName" TEXT NOT NULL,
    "primaryColor" TEXT NOT NULL,
    "secondaryColor" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "logoUrl" TEXT,
    "homeGround" TEXT,
    "personality" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "Player" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "fullName" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "nationality" TEXT NOT NULL,
    "dateOfBirth" TEXT,
    "role" TEXT NOT NULL,
    "battingStyle" TEXT,
    "bowlingStyle" TEXT,
    "bowlingType" TEXT NOT NULL DEFAULT 'NONE',
    "battingPosition" TEXT NOT NULL DEFAULT 'MIDDLE',
    "isOverseas" BOOLEAN NOT NULL DEFAULT false,
    "isUncapped" BOOLEAN NOT NULL DEFAULT false,
    "category" TEXT NOT NULL,
    "basePrice" INTEGER NOT NULL,
    "imageUrl" TEXT,
    "auctionOrder" INTEGER NOT NULL DEFAULT 0,
    "iplMatches" INTEGER,
    "iplRuns" INTEGER,
    "iplBattingAverage" REAL,
    "iplStrikeRate" REAL,
    "iplHighestScore" TEXT,
    "iplHundreds" INTEGER,
    "iplFifties" INTEGER,
    "iplWickets" INTEGER,
    "iplBowlingAverage" REAL,
    "iplEconomy" REAL,
    "iplBestBowling" TEXT,
    "iplCatches" INTEGER,
    "iplStumpings" INTEGER,
    "recentForm" TEXT,
    "statsSource" TEXT,
    "statsReferenceSeason" TEXT,
    "statsLastUpdated" TEXT,
    "statsVerified" BOOLEAN NOT NULL DEFAULT false,
    "battingRating" INTEGER NOT NULL DEFAULT 50,
    "bowlingRating" INTEGER NOT NULL DEFAULT 0,
    "keepingRating" INTEGER NOT NULL DEFAULT 0,
    "fieldingRating" INTEGER NOT NULL DEFAULT 60,
    "formRating" INTEGER,
    "overallRating" INTEGER NOT NULL DEFAULT 50,
    "ratingSource" TEXT NOT NULL DEFAULT 'Editorial game rating (estimate, not a statistic)',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "GameConfig" (
    "id" INTEGER NOT NULL PRIMARY KEY DEFAULT 1,
    "startingPurse" INTEGER NOT NULL DEFAULT 7500,
    "squadSize" INTEGER NOT NULL DEFAULT 20,
    "overseasLimit" INTEGER NOT NULL DEFAULT 8,
    "minIndian" INTEGER NOT NULL DEFAULT 12,
    "minBatters" INTEGER NOT NULL DEFAULT 5,
    "minBowlers" INTEGER NOT NULL DEFAULT 5,
    "minAllRounders" INTEGER NOT NULL DEFAULT 2,
    "minWicketkeepers" INTEGER NOT NULL DEFAULT 1,
    "countdownSeconds" INTEGER NOT NULL DEFAULT 8,
    "bidIncrements" TEXT NOT NULL,
    "scoringWeights" TEXT NOT NULL,
    "categoryOrder" TEXT NOT NULL,
    "defaultDifficulty" TEXT NOT NULL DEFAULT 'MEDIUM',
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Auction" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    "humanTeamCode" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'READY',
    "difficulty" TEXT NOT NULL DEFAULT 'MEDIUM',
    "speed" TEXT NOT NULL DEFAULT 'NORMAL',
    "startingPurse" INTEGER NOT NULL,
    "squadSize" INTEGER NOT NULL,
    "overseasLimit" INTEGER NOT NULL,
    "minIndian" INTEGER NOT NULL,
    "minBatters" INTEGER NOT NULL,
    "minBowlers" INTEGER NOT NULL,
    "minAllRounders" INTEGER NOT NULL,
    "minWicketkeepers" INTEGER NOT NULL,
    "countdownSeconds" INTEGER NOT NULL,
    "bidIncrements" TEXT NOT NULL,
    "scoringWeights" TEXT NOT NULL,
    "round" INTEGER NOT NULL DEFAULT 1,
    "currentLot" INTEGER NOT NULL DEFAULT 0,
    "currentPlayerId" INTEGER,
    "currentBid" INTEGER,
    "currentBidderId" INTEGER,
    "lotStatus" TEXT NOT NULL DEFAULT 'IDLE',
    "completedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Auction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AuctionTeam" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "auctionId" INTEGER NOT NULL,
    "teamId" INTEGER NOT NULL,
    "isHuman" BOOLEAN NOT NULL DEFAULT false,
    "purse" INTEGER NOT NULL,
    "spent" INTEGER NOT NULL DEFAULT 0,
    "playerCount" INTEGER NOT NULL DEFAULT 0,
    "overseasCount" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "AuctionTeam_auctionId_fkey" FOREIGN KEY ("auctionId") REFERENCES "Auction" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AuctionTeam_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AuctionPlayer" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "auctionId" INTEGER NOT NULL,
    "playerId" INTEGER NOT NULL,
    "lotNumber" INTEGER NOT NULL,
    "category" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "round" INTEGER NOT NULL DEFAULT 1,
    "soldPrice" INTEGER,
    "soldToId" INTEGER,
    "soldVia" TEXT,
    CONSTRAINT "AuctionPlayer_auctionId_fkey" FOREIGN KEY ("auctionId") REFERENCES "Auction" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AuctionPlayer_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SquadPlayer" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "auctionId" INTEGER NOT NULL,
    "auctionTeamId" INTEGER NOT NULL,
    "playerId" INTEGER NOT NULL,
    "price" INTEGER NOT NULL,
    "acquiredVia" TEXT NOT NULL DEFAULT 'AUCTION',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SquadPlayer_auctionId_fkey" FOREIGN KEY ("auctionId") REFERENCES "Auction" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SquadPlayer_auctionTeamId_fkey" FOREIGN KEY ("auctionTeamId") REFERENCES "AuctionTeam" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SquadPlayer_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Bid" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "auctionId" INTEGER NOT NULL,
    "playerId" INTEGER NOT NULL,
    "auctionTeamId" INTEGER NOT NULL,
    "amount" INTEGER NOT NULL,
    "isAi" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Bid_auctionId_fkey" FOREIGN KEY ("auctionId") REFERENCES "Auction" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Bid_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Bid_auctionTeamId_fkey" FOREIGN KEY ("auctionTeamId") REFERENCES "AuctionTeam" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AuctionLog" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "auctionId" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuctionLog_auctionId_fkey" FOREIGN KEY ("auctionId") REFERENCES "Auction" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "TeamRanking" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "auctionId" INTEGER NOT NULL,
    "auctionTeamId" INTEGER NOT NULL,
    "rank" INTEGER NOT NULL,
    "overall" REAL NOT NULL,
    "batting" REAL NOT NULL,
    "bowling" REAL NOT NULL,
    "allRounder" REAL NOT NULL,
    "wicketkeeping" REAL NOT NULL,
    "form" REAL NOT NULL,
    "balance" REAL NOT NULL,
    "bench" REAL NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TeamRanking_auctionId_fkey" FOREIGN KEY ("auctionId") REFERENCES "Auction" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TeamRanking_auctionTeamId_fkey" FOREIGN KEY ("auctionTeamId") REFERENCES "AuctionTeam" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "TeamAnalysis" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "auctionTeamId" INTEGER NOT NULL,
    "strengths" TEXT NOT NULL,
    "weaknesses" TEXT NOT NULL,
    "explanation" TEXT NOT NULL,
    "details" TEXT NOT NULL,
    "mostExpensiveId" INTEGER,
    "mostExpensivePrice" INTEGER,
    "bestValueId" INTEGER,
    "bestValuePrice" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TeamAnalysis_auctionTeamId_fkey" FOREIGN KEY ("auctionTeamId") REFERENCES "AuctionTeam" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PlayingXI" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "auctionTeamId" INTEGER NOT NULL,
    "playerIds" TEXT NOT NULL,
    "captainId" INTEGER,
    "viceCaptainId" INTEGER,
    "strength" REAL NOT NULL,
    "autoStrength" REAL NOT NULL,
    "isCustom" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PlayingXI_auctionTeamId_fkey" FOREIGN KEY ("auctionTeamId") REFERENCES "AuctionTeam" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE UNIQUE INDEX "Admin_userId_key" ON "Admin"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Team_code_key" ON "Team"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Player_fullName_key" ON "Player"("fullName");

-- CreateIndex
CREATE INDEX "Player_category_idx" ON "Player"("category");

-- CreateIndex
CREATE INDEX "Player_role_idx" ON "Player"("role");

-- CreateIndex
CREATE INDEX "Auction_userId_idx" ON "Auction"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "AuctionTeam_auctionId_teamId_key" ON "AuctionTeam"("auctionId", "teamId");

-- CreateIndex
CREATE INDEX "AuctionPlayer_auctionId_status_idx" ON "AuctionPlayer"("auctionId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "AuctionPlayer_auctionId_playerId_key" ON "AuctionPlayer"("auctionId", "playerId");

-- CreateIndex
CREATE UNIQUE INDEX "AuctionPlayer_auctionId_lotNumber_key" ON "AuctionPlayer"("auctionId", "lotNumber");

-- CreateIndex
CREATE INDEX "SquadPlayer_auctionTeamId_idx" ON "SquadPlayer"("auctionTeamId");

-- CreateIndex
CREATE UNIQUE INDEX "SquadPlayer_auctionId_playerId_key" ON "SquadPlayer"("auctionId", "playerId");

-- CreateIndex
CREATE INDEX "Bid_auctionId_playerId_idx" ON "Bid"("auctionId", "playerId");

-- CreateIndex
CREATE INDEX "AuctionLog_auctionId_idx" ON "AuctionLog"("auctionId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamRanking_auctionTeamId_key" ON "TeamRanking"("auctionTeamId");

-- CreateIndex
CREATE INDEX "TeamRanking_auctionId_idx" ON "TeamRanking"("auctionId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamAnalysis_auctionTeamId_key" ON "TeamAnalysis"("auctionTeamId");

-- CreateIndex
CREATE UNIQUE INDEX "PlayingXI_auctionTeamId_key" ON "PlayingXI"("auctionTeamId");
