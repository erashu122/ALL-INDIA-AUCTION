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

      // Auto Bid waits if the private limit cannot cover a full next bid step.
      await saveProxyBidLimit(vendorAccount, auctionId, lot.id, type === "FORWARD" ? "135" : "65");
      assert.equal(await prisma.bid.count({ where: { auctionId, isProxy: true } }), 2);
      await saveProxyBidLimit(vendorAccount, auctionId, lot.id, type === "FORWARD" ? "160" : "40");
      assert.equal((await getVendorBidRoom(vendorAccount, auctionId))?.lots[0].myLastBid, type === "FORWARD" ? "140.00" : "60.00");
      assert.equal((await getVendorBidRoom(competitor, auctionId))?.lots[0].proxyLimit, null);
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

test("Bid to Win submits the displayed step and rejects stale, leading, out-of-range and closed bids", async () => {
  const [client, vendor] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { email: "client@example.test" } }),
    prisma.user.findUniqueOrThrow({ where: { email: "vendor@example.test" } }),
  ]);
  const membership = await prisma.userOrganization.findFirstOrThrow({ where: { userId: vendor.id, isPrimary: true } });
  const competitorOrg = await prisma.organization.create({ data: { type: "VENDOR", legalName: "Bid to Win test party" } });
  const auctionIds: string[] = [];
  let competitorId: string | undefined;
  try {
    const competitor = await prisma.user.create({ data: {
      name: "Bid to Win test account", email: `quick-${randomUUID()}@example.test`, role: "VENDOR",
      organizations: { create: { organizationId: competitorOrg.id, isPrimary: true } },
    } });
    competitorId = competitor.id;
    for (const type of ["FORWARD", "REVERSE"] as const) {
      const forward = type === "FORWARD";
      const { id: auctionId } = await createDraftAuction(client, {
        title: `Bid to Win ${type}`, category: "Test", type, visibility: "PRIVATE", participationType: "RESTRICTED",
        scheduledStartAt: new Date(Date.now() - 1_000), endAt: new Date(Date.now() + 120_000), timezone: "UTC",
        currency: "INR", bidStepAmount: 10, emdRequired: false, autoExtensionEnabled: false,
        maximumBidValue: forward ? 120 : undefined, minimumBidValue: forward ? undefined : 80,
        items: [{ lotNumber: "1", name: "Quick bid lot", quantity: 1, unit: "unit", startingPrice: 100 }],
      });
      auctionIds.push(auctionId);
      const { items: [lot] } = await prisma.auction.update({ where: { id: auctionId }, data: { status: "PUBLISHED" }, include: { items: true } });
      await prisma.vendorParticipation.createMany({
        data: [membership.organizationId, competitorOrg.id].map((vendorOrganizationId) => ({
          auctionId, vendorOrganizationId, status: "APPROVED", eligibilityStatus: "ELIGIBLE",
        })),
      });

      const bidder = { ...vendor, mustChangePassword: false };
      const first = forward ? "110.00" : "90.00";
      const second = forward ? "120.00" : "80.00";
      assert.equal((await getVendorBidRoom(bidder, auctionId))?.lots[0].bidToWin, first);
      await assert.rejects(placeLiveBid(bidder, auctionId, lot.id, "100", "bid-to-win"), /price changed/);
      assert.equal((await placeLiveBid(bidder, auctionId, lot.id, first, "bid-to-win")).amount, first);
      assert.equal((await getVendorBidRoom(bidder, auctionId))?.lots[0].bidToWin, null);
      await assert.rejects(placeLiveBid(bidder, auctionId, lot.id, second, "bid-to-win"), /already leading/);
      await assert.rejects(placeLiveBid(competitor, auctionId, lot.id, first, "bid-to-win"), /price changed/);
      assert.equal((await getVendorBidRoom(competitor, auctionId))?.lots[0].bidToWin, second);

      const results = await Promise.allSettled([1, 2].map(() => placeLiveBid(competitor, auctionId, lot.id, second, "bid-to-win")));
      assert.equal(results.filter(({ status }) => status === "fulfilled").length, 1);
      assert.equal(await prisma.bid.count({ where: { auctionId } }), 2);
      assert.equal((await getVendorBidRoom(bidder, auctionId))?.lots[0].bidToWin, null);
      await assert.rejects(placeLiveBid(bidder, auctionId, lot.id, forward ? "130" : "70", "bid-to-win"), /unavailable/);

      await prisma.auction.update({ where: { id: auctionId }, data: { scheduledEndAt: new Date() } });
      await assert.rejects(placeLiveBid(bidder, auctionId, lot.id, second, "bid-to-win"), /closed/);
      assert.equal(await prisma.bid.count({ where: { auctionId } }), 2);
    }
  } finally {
    for (const auctionId of auctionIds) {
      await prisma.auditLog.deleteMany({ where: { OR: [{ entityId: auctionId }, { newValue: { path: ["auctionId"], equals: auctionId } }] } });
      await prisma.auction.delete({ where: { id: auctionId } });
    }
    if (competitorId) await prisma.user.delete({ where: { id: competitorId } });
    await prisma.organization.delete({ where: { id: competitorOrg.id } });
    await prisma.$disconnect();
  }
});
