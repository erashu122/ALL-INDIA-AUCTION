import assert from "node:assert/strict";
import test from "node:test";

import { prisma } from "../../lib/prisma.ts";
import { getAdminReportRows } from "../../services/admin-reports.ts";
import { getAdminLiveAuction, listAdminLiveAuctions, updateAdminLiveAuction } from "../../services/admin-live-auctions.ts";
import { createDraftAuction } from "../../services/auction-drafts.ts";
import {
  declareLiveAuctionResults,
  getVendorBidRoom,
  listVendorBidHistory,
  listVendorLiveAuctions,
  listVendorWonLots,
  LiveAuctionError,
  placeLiveBid,
} from "../../services/live-auctions.ts";

test("live auctions gate bids, serialize competing writes, and declare lot winners", async () => {
  const [vendorUser, admin, client] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { email: "vendor@example.test" }, include: { organizations: true } }),
    prisma.user.findUniqueOrThrow({ where: { email: "admin@example.test" } }),
    prisma.user.findUniqueOrThrow({ where: { email: "client@example.test" } }),
  ]);
  const vendorOrganizationId = vendorUser.organizations.find((membership) => membership.isPrimary)?.organizationId;
  assert.ok(vendorOrganizationId);
  const vendor = { ...vendorUser, mustChangePassword: false };
  const auctionIds: string[] = [];

  try {
    for (const type of ["FORWARD", "REVERSE"] as const) {
      const start = new Date(Date.now() - 60_000);
      const end = new Date(Date.now() + 60_000);
      const auction = await createDraftAuction(client, {
        type, title: `Test live ${type}`, category: "Test", visibility: "PUBLIC", participationType: "OPEN",
        scheduledStartAt: start, endAt: end, timezone: "UTC", currency: "INR",
        bidStepAmount: 10, autoExtensionEnabled: true, extensionDurationMinutes: 2, emdRequired: true, emdAmount: 50,
        items: [
          { lotNumber: "01", name: "Test lot", quantity: 1, unit: "unit", startingPrice: 100 },
          { lotNumber: "02", name: "Unselected lot", quantity: 1, unit: "unit", startingPrice: 100 },
        ],
      });
      auctionIds.push(auction.id);
      const {
        items: [lot, otherLot],
      } = await prisma.auction.update({
        where: { id: auction.id },
        data: { status: "PUBLISHED", maximumExtensions: 1 },
        include: { items: { orderBy: { lotNumber: "asc" } } },
      });
      await assert.rejects(placeLiveBid(vendor, auction.id, lot.id, "100"), LiveAuctionError);

      const participation = await prisma.vendorParticipation.create({
        data: { auctionId: auction.id, vendorOrganizationId, status: "APPROVED", eligibilityStatus: "ELIGIBLE" },
      });
      if (type === "FORWARD") {
        await assert.rejects(placeLiveBid(vendor, auction.id, lot.id, "100"), LiveAuctionError);
        await prisma.emdRecord.create({
          data: { auctionId: auction.id, participationId: participation.id, vendorOrganizationId, required: true, status: "VERIFIED" },
        });
      } else {
        const event = await prisma.auction.findUniqueOrThrow({ where: { id: auction.id } });
        assert.equal(event.emdRequired, false);
        assert.equal(event.emdAmount, null);
        assert.equal(await prisma.emdRecord.count({ where: { auctionId: auction.id } }), 0);
      }
      await assert.rejects(placeLiveBid({ ...vendor, mustChangePassword: true }, auction.id, lot.id, "100"), LiveAuctionError);
      assert.ok((await listVendorLiveAuctions(vendor)).some(({ id }) => id === auction.id));
      assert.ok((await listAdminLiveAuctions(admin)).open.some(({ id }) => id === auction.id));
      await assert.rejects(updateAdminLiveAuction(vendor, auction.id, { type: "notice", message: "Blocked" }), LiveAuctionError);
      await updateAdminLiveAuction(admin, auction.id, { type: "notice", message: "Test auction announcement" });
      assert.equal((await getVendorBidRoom(vendor, auction.id))?.notice?.message, "Test auction announcement");
      await assert.rejects(placeLiveBid(vendor, auction.id, lot.id, type === "FORWARD" ? "99" : "101"), LiveAuctionError);
      await assert.rejects(declareLiveAuctionResults(admin, auction.id), LiveAuctionError);

      const openings = await Promise.allSettled([
        placeLiveBid(vendor, auction.id, lot.id, "100"),
        placeLiveBid(vendor, auction.id, lot.id, "100"),
      ]);
      assert.equal(openings.filter(({ status }) => status === "fulfilled").length, 1);
      assert.ok(openings.some((outcome) => outcome.status === "rejected" && outcome.reason instanceof LiveAuctionError));
      await assert.rejects(placeLiveBid(vendor, auction.id, lot.id, type === "FORWARD" ? "109" : "91"), LiveAuctionError);
      const finalAmount = type === "FORWARD" ? "110" : "90";
      const finalBid = await placeLiveBid(vendor, auction.id, lot.id, finalAmount);

      const room = await getVendorBidRoom(vendor, auction.id);
      assert.equal(room?.status, "EXTENDED");
      assert.equal(room.endsAt, new Date(end.getTime() + 120_000).toISOString());
      assert.equal(room.lots[1].endsAt, end.toISOString());
      assert.equal(room.lots[0].leadingBid, `${finalAmount}.00`);
      assert.equal(room.lots[0].leading, true);
      const extension = { type: "extend", lotIds: [lot.id], minutes: 1, reason: "Test extension" } as const;
      await updateAdminLiveAuction(admin, auction.id, { ...extension, lotIds: [lot.id] }, "test-extension");
      await updateAdminLiveAuction(admin, auction.id, { ...extension, lotIds: [lot.id] }, "test-extension");
      const adminRoom = await getAdminLiveAuction(admin, auction.id);
      assert.equal(adminRoom?.items[0].endsAt.getTime(), end.getTime() + 180_000);
      assert.equal(adminRoom?.items[1].endsAt.getTime(), end.getTime());
      assert.equal(adminRoom?.events.filter(({ action }) => action === "LIVE_LOTS_EXTENDED").length, 1);
      await updateAdminLiveAuction(admin, auction.id, { type: "clear-notice" });
      assert.equal((await getVendorBidRoom(vendor, auction.id))?.notice, null);
      await prisma.auctionItem.update({ where: { id: otherLot.id }, data: { biddingEndsAt: new Date(Date.now() - 1_000) } });
      await assert.rejects(placeLiveBid(vendor, auction.id, otherLot.id, "100"), /lot has closed/);
      await assert.rejects(updateAdminLiveAuction(admin, auction.id, { ...extension, lotIds: [otherLot.id] }), /closed or unavailable/);
      assert.ok((await listVendorBidHistory(vendor)).some(({ id }) => id === finalBid.id));
      const bids = await getAdminReportRows(admin, "bids", { auctionId: auction.id, limit: 10 });
      assert.deepEqual(bids.map((row) => row[2]), ["2", "1"]);
      const standings = await getAdminReportRows(admin, "standings", { auctionId: auction.id, limit: 10 });
      assert.equal(standings.length, 1);
      assert.equal(standings[0][2], "1");
      assert.equal(standings[0][4], `INR ${finalAmount}.00`);

      await prisma.auction.update({ where: { id: auction.id }, data: { scheduledEndAt: new Date() } });
      await assert.rejects(placeLiveBid(vendor, auction.id, lot.id, "120"), LiveAuctionError);
      await declareLiveAuctionResults(admin, auction.id);
      await assert.rejects(declareLiveAuctionResults(admin, auction.id), LiveAuctionError);
      const result = await prisma.auctionResult.findUniqueOrThrow({
        where: { auctionId_auctionItemId: { auctionId: auction.id, auctionItemId: lot.id } },
      });
      assert.equal(result.winningBidId, finalBid.id);
      assert.ok((await listVendorWonLots(vendor)).some(({ id }) => id === result.id));
      const awards = await getAdminReportRows(admin, "awards", { auctionId: auction.id, limit: 10 });
      assert.equal(awards.find((row) => row[1].startsWith("01 ·"))?.[4], `INR ${finalAmount}.00`);
    }
  } finally {
    for (const auctionId of auctionIds) {
      await prisma.auditLog.deleteMany({ where: { OR: [{ entityId: auctionId }, { newValue: { path: ["auctionId"], equals: auctionId } }] } });
      await prisma.auction.delete({ where: { id: auctionId } });
    }
    await prisma.$disconnect();
  }
});
