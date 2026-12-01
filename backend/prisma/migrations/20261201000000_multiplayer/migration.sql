-- Multiplayer rooms: join code on Auction, human owner on AuctionTeam.
ALTER TABLE "Auction" ADD COLUMN "isMultiplayer" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Auction" ADD COLUMN "roomCode" TEXT;
CREATE UNIQUE INDEX "Auction_roomCode_key" ON "Auction"("roomCode");

-- SQLite cannot add a foreign key with ALTER TABLE, so AuctionTeam is rebuilt.
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_AuctionTeam" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "auctionId" INTEGER NOT NULL,
    "teamId" INTEGER NOT NULL,
    "isHuman" BOOLEAN NOT NULL DEFAULT false,
    "userId" INTEGER,
    "purse" INTEGER NOT NULL,
    "spent" INTEGER NOT NULL DEFAULT 0,
    "playerCount" INTEGER NOT NULL DEFAULT 0,
    "overseasCount" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "AuctionTeam_auctionId_fkey" FOREIGN KEY ("auctionId") REFERENCES "Auction" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AuctionTeam_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AuctionTeam_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
-- Existing single-player auctions: the human team belongs to the auction's owner.
INSERT INTO "new_AuctionTeam" ("id", "auctionId", "teamId", "isHuman", "userId", "purse", "spent", "playerCount", "overseasCount")
SELECT t."id", t."auctionId", t."teamId", t."isHuman", CASE WHEN t."isHuman" THEN a."userId" ELSE NULL END, t."purse", t."spent", t."playerCount", t."overseasCount"
FROM "AuctionTeam" t JOIN "Auction" a ON a."id" = t."auctionId";
DROP TABLE "AuctionTeam";
ALTER TABLE "new_AuctionTeam" RENAME TO "AuctionTeam";
CREATE UNIQUE INDEX "AuctionTeam_auctionId_teamId_key" ON "AuctionTeam"("auctionId", "teamId");
CREATE INDEX "AuctionTeam_userId_idx" ON "AuctionTeam"("userId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
