import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { prisma } from "../../lib/prisma.ts";
import { createDraftAuction } from "../../services/auction-drafts.ts";
import { getEventBidPermissions, updateEventBidPermissions, type UpdateEventBidPermissions } from "../../services/event-bid-permissions.ts";
import { getVendorBidRoom, placeLiveBid, saveProxyBidLimit } from "../../services/live-auctions.ts";

test("admin can find and withdraw one party's access in a 300-party, 300-lot event", async () => {
  const [admin, client, vendor] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { email: "admin@example.test" } }),
    prisma.user.findUniqueOrThrow({ where: { email: "client@example.test" } }),
    prisma.user.findUniqueOrThrow({ where: { email: "vendor@example.test" }, include: { organizations: true } }),
  ]);
  const vendorId = vendor.organizations.find((membership) => membership.isPrimary)?.organizationId;
  assert.ok(vendorId);
  const bidder = { ...vendor, mustChangePassword: false };
  const manager = { ...admin, mustChangePassword: false };
  const prefix = `Bid access ${randomUUID()}`;
  const auction = await createDraftAuction(client, {
    type: "FORWARD", title: prefix, category: "Test", visibility: "PUBLIC", participationType: "RESTRICTED",
    scheduledStartAt: new Date(Date.now() - 60_000), endAt: new Date(Date.now() + 600_000), timezone: "UTC",
    currency: "INR", bidStepAmount: 10, autoExtensionEnabled: false, emdRequired: true, emdAmount: 50,
    items: [{ lotNumber: "001", name: "First lot", quantity: 1, unit: "unit", startingPrice: 100 }],
  });
  try {
    const { items: [firstLot] } = await prisma.auction.update({
      where: { id: auction.id }, data: { status: "APPROVED" }, include: { items: true },
    });
    const [additionalParties, additionalLots] = await Promise.all([
      prisma.organization.createManyAndReturn({
        data: Array.from({ length: 299 }, (_, index) => ({ type: "VENDOR", legalName: `${prefix} · ${index + 2}` })),
        select: { id: true },
      }),
      prisma.auctionItem.createManyAndReturn({
        data: Array.from({ length: 299 }, (_, index) => ({
          auctionId: auction.id, lotNumber: String(index + 2).padStart(3, "0"), name: `Test lot ${index + 2}`,
          quantity: 1, unit: "unit", startingPrice: 100,
        })),
        select: { id: true, lotNumber: true },
      }),
    ]);
    const secondLot = additionalLots.find(({ lotNumber }) => lotNumber === "002");
    assert.ok(secondLot);
    const change: UpdateEventBidPermissions = { operation: "grant", vendorIds: [vendorId], lotIds: [firstLot.id], reason: "", withdrawBids: false };
    await assert.rejects(updateEventBidPermissions(bidder, auction.id, change), /permission to manage/);
    await assert.rejects(updateEventBidPermissions(manager, auction.id, { ...change, lotIds: ["invalid-lot"] }), /unavailable/);
    await updateEventBidPermissions(manager, auction.id, change);
    await prisma.auction.update({ where: { id: auction.id }, data: { status: "PUBLISHED" } });
    const emd = await prisma.emdRecord.findUniqueOrThrow({ where: { auctionId_vendorOrganizationId: { auctionId: auction.id, vendorOrganizationId: vendorId } } });
    assert.equal(emd.status, "PENDING");
    await assert.rejects(placeLiveBid(bidder, auction.id, firstLot.id, "100"), /ineligible/);
    await prisma.emdRecord.update({ where: { id: emd.id }, data: { status: "VERIFIED" } });
    await updateEventBidPermissions(manager, auction.id, change);
    assert.deepEqual((await getVendorBidRoom(bidder, auction.id))?.lots.map(({ id }) => id), [firstLot.id]);
    await assert.rejects(saveProxyBidLimit(bidder, auction.id, secondLot.id, "120"), /permission/);
    await assert.rejects(placeLiveBid(bidder, auction.id, secondLot.id, "100"), /permission/);
    const bid = await placeLiveBid(bidder, auction.id, firstLot.id, "100");

    const vendorIds = [vendorId, ...additionalParties.map(({ id }) => id)];
    await updateEventBidPermissions(manager, auction.id, { ...change, vendorIds, lotIds: null });
    const controls = await getEventBidPermissions(manager, auction.id);
    assert.equal(controls?.lots.length, 300);
    assert.equal(controls?.vendors.filter(({ allowedLotCount }) => allowedLotCount === 300).length, 300);
    assert.equal((await getVendorBidRoom(bidder, auction.id))?.lots.length, 300);

    await saveProxyBidLimit(bidder, auction.id, secondLot.id, "120");
    const withdrawn = await updateEventBidPermissions(manager, auction.id, {
      ...change, operation: "revoke", lotIds: [secondLot.id], reason: "Wrong lot assignment", withdrawBids: true,
    });
    assert.equal(withdrawn.withdrawnBidCount, 1);
    assert.equal(await prisma.proxyBidLimit.count({ where: { auctionItemId: secondLot.id, vendorOrganizationId: vendorId } }), 0);
    assert.equal((await getVendorBidRoom(bidder, auction.id))?.lots.length, 299);

    await updateEventBidPermissions(manager, auction.id, { ...change, operation: "revoke", lotIds: null, reason: "Party removed" });
    assert.equal(await getVendorBidRoom(bidder, auction.id), null);
    assert.equal((await prisma.bid.findUniqueOrThrow({ where: { id: bid.id } })).status, "ACCEPTED");
    assert.equal(await prisma.vendorParticipation.count({ where: { auctionId: auction.id, status: "APPROVED" } }), 299);
    assert.equal((await prisma.emdRecord.findUniqueOrThrow({ where: { id: emd.id } })).status, "VERIFIED");
  } finally {
    await prisma.auditLog.deleteMany({ where: { OR: [{ entityId: auction.id }, { newValue: { path: ["auctionId"], equals: auction.id } }] } });
    await prisma.auction.delete({ where: { id: auction.id } });
    await prisma.organization.deleteMany({ where: { legalName: { startsWith: prefix } } });
    await prisma.$disconnect();
  }
});
