import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { prisma } from "../../lib/prisma.ts";
import { changeDraftSubEvent, createDraftAuction, updateDraftAuction } from "../../services/auction-drafts.ts";
import { getPublicAuction, publishAuction } from "../../services/auction-publishing.ts";
import { approveAuction, startAuctionReview, submitAuctionForReview } from "../../services/auction-review.ts";
import { updateEventBidPermissions } from "../../services/event-bid-permissions.ts";
import { getVendorBidRoom, listVendorLiveAuctions } from "../../services/live-auctions.ts";

test("an admin creates an event, adds sub-events, gets approval and grants access before publication", async () => {
  const [adminUser, vendorUser] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { email: "admin@example.test" } }),
    prisma.user.findUniqueOrThrow({ where: { email: "vendor@example.test" }, include: { organizations: true } }),
  ]);
  const admin = { ...adminUser, mustChangePassword: false };
  const vendor = { ...vendorUser, mustChangePassword: false };
  const vendorId = vendorUser.organizations.find(({ isPrimary }) => isPrimary)?.organizationId;
  assert.ok(vendorId);
  const newClientOrganizationName = `Event customer ${randomUUID()}`;
  const start = new Date(Date.now() - 60_000);
  const draft = {
    title: "Restricted event workflow", category: "Test", type: "FORWARD", currency: "INR",
    visibility: "PRIVATE", participationType: "RESTRICTED", scheduledStartAt: start,
    endAt: new Date(start.getTime() + 600_000), timezone: "Asia/Kolkata", items: [], bidStepAmount: 10,
    emdRequired: false, autoExtensionEnabled: false,
  } as const;
  const { id: auctionId } = await createDraftAuction(admin, draft, { newClientOrganizationName });
  const { clientOrganizationId } = await prisma.auction.findUniqueOrThrow({ where: { id: auctionId } });
  const item = { lotNumber: "41", name: "Steel scrap", quantity: "4", unit: "kg", startingPrice: "100" };
  const permissions = { operation: "grant", vendorIds: [vendorId], lotIds: null, reason: "", withdrawBids: false } as const;
  const revision = async () => (await prisma.auction.findUniqueOrThrow({ where: { id: auctionId } })).updatedAt.toISOString();
  const appearsLive = async () => (await listVendorLiveAuctions(vendor)).some(({ id }) => id === auctionId);

  try {
    await assert.rejects(createDraftAuction(admin, draft, { newClientOrganizationName }), /already exists/);
    await assert.rejects(submitAuctionForReview(admin, auctionId), /at least one lot/);
    const firstRevision = await revision();
    await assert.rejects(changeDraftSubEvent(vendor, auctionId, { item, updatedAt: firstRevision }), /Admin access/);
    await changeDraftSubEvent(admin, auctionId, { item, updatedAt: firstRevision });
    await assert.rejects(changeDraftSubEvent(admin, auctionId, { item, updatedAt: firstRevision }), /changed elsewhere/);
    const lot = await prisma.auctionItem.findFirstOrThrow({ where: { auctionId } });
    await changeDraftSubEvent(admin, auctionId, { lotId: lot.id, item: { ...item, name: "Sorted steel scrap" }, updatedAt: await revision() });
    await updateDraftAuction(admin, auctionId, { ...draft, clientOrganizationId, title: "Event with saved sub-events", updatedAt: new Date(await revision()) }, { preserveItems: true });
    assert.equal((await prisma.auctionItem.findUniqueOrThrow({ where: { id: lot.id } })).name, "Sorted steel scrap");

    await assert.rejects(updateEventBidPermissions(admin, auctionId, { ...permissions, vendorIds: [vendorId] }), /approved/);
    await submitAuctionForReview(admin, auctionId);
    await assert.rejects(changeDraftSubEvent(admin, auctionId, { lotId: lot.id, updatedAt: await revision() }), /draft event/);
    await startAuctionReview(admin, auctionId);
    await approveAuction(admin, auctionId);
    await assert.rejects(publishAuction(admin, auctionId), /Grant at least one vendor/);
    assert.equal(await appearsLive(), false);
    await updateEventBidPermissions(admin, auctionId, { ...permissions, vendorIds: [vendorId], lotIds: [lot.id] });
    assert.equal(await appearsLive(), false);

    await publishAuction(admin, auctionId);
    assert.equal(await getPublicAuction(auctionId), null);
    assert.equal(await appearsLive(), true);
    assert.deepEqual((await getVendorBidRoom(vendor, auctionId))?.lots.map(({ id }) => id), [lot.id]);
  } finally {
    await prisma.auditLog.deleteMany({ where: { entityId: { in: [auctionId, clientOrganizationId] } } });
    await prisma.auction.delete({ where: { id: auctionId } });
    await prisma.organization.delete({ where: { id: clientOrganizationId } });
    await prisma.$disconnect();
  }
});
