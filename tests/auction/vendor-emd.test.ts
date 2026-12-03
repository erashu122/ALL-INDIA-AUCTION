import assert from "node:assert/strict";
import test from "node:test";

import { prisma } from "../../lib/prisma.ts";
import { createDraftAuction } from "../../services/auction-drafts.ts";
import { publishAuction } from "../../services/auction-publishing.ts";
import { EmdError, listEmdRecords, updateEmdInstructions, updateEmdRecord } from "../../services/emd.ts";
import { updateEventBidPermissions, type UpdateEventBidPermissions } from "../../services/event-bid-permissions.ts";
import { getVendorBidRoom, listVendorLiveAuctions } from "../../services/live-auctions.ts";
import { getVendorAuctionView, getVendorDiscoverableAuctions } from "../../services/vendor-participation.ts";

test("an assigned vendor can submit EMD for a private reverse auction before receiving bidding access", async () => {
  const [client, adminUser, vendorUser] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { email: "client@example.test" } }),
    prisma.user.findUniqueOrThrow({ where: { email: "admin@example.test" } }),
    prisma.user.findUniqueOrThrow({ where: { email: "vendor@example.test" }, include: { organizations: true } }),
  ]);
  const admin = { ...adminUser, mustChangePassword: false };
  const vendor = { ...vendorUser, mustChangePassword: false };
  const vendorOrganizationId = vendorUser.organizations.find(({ isPrimary }) => isPrimary)?.organizationId;
  assert.ok(vendorOrganizationId);
  const auction = await createDraftAuction(client, {
    type: "REVERSE", category: "Test", title: "Private reverse EMD test", participationType: "RESTRICTED",
    scheduledStartAt: new Date(Date.now() - 60_000), endAt: new Date(Date.now() + 600_000),
    timezone: "Asia/Kolkata", visibility: "PRIVATE", currency: "INR", autoExtensionEnabled: false,
    emdRequired: true, emdAmount: 300, bidStepAmount: 10,
    items: ["01", "02"].map((lotNumber) => ({ lotNumber, name: `Lot ${lotNumber}`, quantity: 1, unit: "unit", startingPrice: 100 })),
  });
  try {
    const { items: [assignedLot, otherLot] } = await prisma.auction.update({
      where: { id: auction.id }, data: { status: "APPROVED" }, include: { items: { orderBy: { lotNumber: "asc" } } },
    });
    const grant: UpdateEventBidPermissions = { operation: "grant", vendorIds: [vendorOrganizationId], lotIds: [assignedLot.id], reason: "", withdrawBids: false };
    await assert.rejects(updateEmdInstructions(vendor, auction.id, "Untrusted instructions"), EmdError);
    assert.equal(await getVendorAuctionView(vendor, auction.id), null);
    await updateEventBidPermissions(admin, auction.id, grant);
    const pending = (await listEmdRecords(vendor, { auctionId: auction.id })).records[0];
    assert.equal(pending.canSubmit, false);
    assert.match(pending.submissionUnavailable ?? "", /published/);
    await assert.rejects(updateEmdRecord(vendor, pending.id, "submit", "TEST-UTR-001"), EmdError);
    await publishAuction(admin, auction.id);
    await updateEmdInstructions(admin, auction.id, "Use the beneficiary details in the official event notice.");

    const event = (await getVendorDiscoverableAuctions(vendor)).find(({ id }) => id === auction.id);
    assert.equal(event?.participations[0].emdRecords[0].status, "PENDING");
    assert.deepEqual((await getVendorAuctionView(vendor, auction.id))?.auction.items.map(({ id }) => id), [assignedLot.id]);
    assert.notEqual(assignedLot.id, otherLot.id);
    const payable = (await listEmdRecords(vendor, { auctionId: auction.id })).records[0];
    assert.equal(payable.canSubmit, true);
    assert.match(payable.paymentInstructions ?? "", /beneficiary/);
    assert.equal(await getVendorBidRoom(vendor, auction.id), null);

    await updateEventBidPermissions(admin, auction.id, { ...grant, operation: "revoke", reason: "Check lot assignment" });
    assert.equal((await listEmdRecords(vendor, { auctionId: auction.id })).records[0].canSubmit, false);
    await assert.rejects(updateEmdRecord(vendor, pending.id, "submit", "TEST-UTR-001"), /at least one lot/);
    await updateEventBidPermissions(admin, auction.id, grant);
    assert.equal(await updateEmdRecord(vendor, pending.id, "submit", "TEST-UTR-001"), "SUBMITTED");
    assert.equal(await getVendorBidRoom(vendor, auction.id), null);
    assert.equal(await updateEmdRecord(admin, pending.id, "verify"), "VERIFIED");
    assert.ok((await listVendorLiveAuctions(vendor)).some(({ id }) => id === auction.id));
  } finally {
    await prisma.auditLog.deleteMany({ where: { OR: [{ entityId: auction.id }, { newValue: { path: ["auctionId"], equals: auction.id } }] } });
    await prisma.paymentRecord.deleteMany({ where: { auctionId: auction.id } });
    await prisma.auction.delete({ where: { id: auction.id } });
    await prisma.$disconnect();
  }
});
