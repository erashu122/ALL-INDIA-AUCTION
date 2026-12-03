ALTER TABLE "Bid" ADD COLUMN "isProxy" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "ProxyBidLimit" (
    "auctionItemId" TEXT NOT NULL,
    "vendorOrganizationId" TEXT NOT NULL,
    "configuredById" TEXT,
    "amount" DECIMAL(18,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProxyBidLimit_pkey" PRIMARY KEY ("auctionItemId", "vendorOrganizationId")
);

CREATE INDEX "ProxyBidLimit_vendorOrganizationId_idx" ON "ProxyBidLimit"("vendorOrganizationId");
ALTER TABLE "ProxyBidLimit" ADD CONSTRAINT "ProxyBidLimit_auctionItemId_fkey" FOREIGN KEY ("auctionItemId") REFERENCES "AuctionItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProxyBidLimit" ADD CONSTRAINT "ProxyBidLimit_vendorOrganizationId_fkey" FOREIGN KEY ("vendorOrganizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProxyBidLimit" ADD CONSTRAINT "ProxyBidLimit_configuredById_fkey" FOREIGN KEY ("configuredById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
