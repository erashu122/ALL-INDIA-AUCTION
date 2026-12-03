ALTER TABLE "VendorParticipation" ADD COLUMN "allLotsAllowed" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE "LotBidPermission" (
    "participationId" TEXT NOT NULL,
    "auctionItemId" TEXT NOT NULL,
    "allowed" BOOLEAN NOT NULL,
    CONSTRAINT "LotBidPermission_pkey" PRIMARY KEY ("participationId", "auctionItemId"),
    CONSTRAINT "LotBidPermission_participationId_fkey" FOREIGN KEY ("participationId") REFERENCES "VendorParticipation"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LotBidPermission_auctionItemId_fkey" FOREIGN KEY ("auctionItemId") REFERENCES "AuctionItem"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "LotBidPermission_auctionItemId_idx" ON "LotBidPermission"("auctionItemId");
