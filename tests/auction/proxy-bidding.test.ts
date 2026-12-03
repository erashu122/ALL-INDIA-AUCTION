import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { prisma } from "../../lib/prisma.ts";
import { createDraftAuction } from "../../services/auction-drafts.ts";
import { getVendorBidRoom, placeLiveBid, saveProxyBidLimit } from "../../services/live-auctions.ts";

test("forward ceilings and reverse floors respond to bids without exposing private limits", async () => {
  const [client, vendorAccount] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { email: "client@example.test" }, select: { id: true, email: true, name: true, role: true } }),
    prisma.user.findUniqueOrThrow({ where: { email: "vendor@example.test" }, select: { id: true, email: true, name: true, role: true } }),
  ]);
  const owner = await prisma.userOrganization.findFirstOrThrow({ where: { userId: vendorAccount.id, isPrimary: true } });
  const competitorOrg = await prisma.organization.create({ data: { type: "VENDOR", legalName: "Proxy test bidder" } });
  const auctions: string[] = [];
  let competitorId: string | undefined;
  try {
    const competitor = await prisma.user.create({
      data: {
        name: "Proxy test bidder", email: `proxy-${randomUUID()}@example.test`, role: "VENDOR",
        organizations: { create: { organizationId: competitorOrg.id, isPrimary: true } },
      },
      select: { id: true, email: true, name: true, role: true },
    });
    competitorId = competitor.id;
    for (const type of ["FORWARD", "REVERSE"] as const) {
      const { id: auctionId } = await createDraftAuction(client, {
        title: "Proxy test auction", category: "Test", type, visibility: "PUBLIC", participationType: "OPEN",
        scheduledStartAt: new Date(Date.now() - 1_000), endAt: new Date(Date.now() + 120_000),
        timezone: "UTC", currency: "INR", bidStepAmount: 10, emdRequired: false, autoExtensionEnabled: false,
        items: [{ lotNumber: "1", name: "Proxy test lot", quantity: 1, unit: "unit", startingPrice: 100 }],
      });
      auctions.push(auctionId);
      await prisma.auction.update({ where: { id: auctionId }, data: { status: "PUBLISHED" } });
      const lot = await prisma.auctionItem.findFirstOrThrow({ where: { auctionId } });
      await prisma.vendorParticipation.createMany({
        data: [owner.organizationId, competitorOrg.id].map((vendorOrganizationId) => ({
          auctionId, vendorOrganizationId, status: "APPROVED", eligibilityStatus: "ELIGIBLE",
        })),
      });

      const limit = type === "FORWARD" ? "150" : "50";
      await saveProxyBidLimit(vendorAccount, auctionId, lot.id, limit);
      const opening = await getVendorBidRoom(competitor, auctionId);
      assert.equal(opening?.lots[0].proxyLimit, null);
      assert.equal(opening?.lots[0].leadingBid, "100.00");
      assert.equal(opening?.lots[0].myLastBid, null);
      assert.equal(opening?.lots[0].myRank, null);

      await placeLiveBid(competitor, auctionId, lot.id, type === "FORWARD" ? "110" : "90");
      const response = await getVendorBidRoom(vendorAccount, auctionId);
      assert.equal(response?.lots[0].proxyLimit, `${limit}.00`);
      assert.equal(response?.lots[0].leading, true);
      assert.equal(response?.lots[0].leadingBid, type === "FORWARD" ? "120.00" : "80.00");
      assert.equal(response?.lots[0].myLastBid, response?.lots[0].leadingBid);
      assert.equal(response?.lots[0].myRank, 1);
      const competingLot = (await getVendorBidRoom(competitor, auctionId))?.lots[0];
      assert.equal(competingLot?.myLastBid, type === "FORWARD" ? "110.00" : "90.00");
      assert.equal(competingLot?.myRank, 2);
      assert.equal(await prisma.bid.count({ where: { auctionId, isProxy: true } }), 2);

      await saveProxyBidLimit(vendorAccount, auctionId, lot.id, null);
      await placeLiveBid(competitor, auctionId, lot.id, type === "FORWARD" ? "130" : "70");
      const finalLot = (await getVendorBidRoom(competitor, auctionId))?.lots[0];
      assert.equal(finalLot?.leading, true);
      assert.equal(finalLot?.myRank, 1);
      assert.equal(finalLot?.bidCount, 4);
      assert.equal(finalLot?.quantity, "1");
      assert.equal(finalLot?.unit, "unit");
      assert.equal(await prisma.bid.count({ where: { auctionId, isProxy: true } }), 2);
    }
  } finally {
    for (const auctionId of auctions) {
      await prisma.auditLog.deleteMany({ where: { OR: [{ entityId: auctionId }, { newValue: { path: ["auctionId"], equals: auctionId } }] } });
      await prisma.auction.delete({ where: { id: auctionId } });
    }
    if (competitorId) await prisma.user.delete({ where: { id: competitorId } });
    await prisma.organization.delete({ where: { id: competitorOrg.id } });
    await prisma.$disconnect();
  }
});
