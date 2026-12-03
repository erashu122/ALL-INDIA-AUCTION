import assert from "node:assert/strict";
import test from "node:test";

import { prisma } from "../../lib/prisma.ts";
import { createDraftAuction, type DraftAuctionInput } from "../../services/auction-drafts.ts";
import { publishAuction } from "../../services/auction-publishing.ts";
import { submitAuctionForReview } from "../../services/auction-review.ts";
import { listEmdRecords, updateEmdRecord } from "../../services/emd.ts";
import { updateEventBidPermissions } from "../../services/event-bid-permissions.ts";
import { getVendorBidRoom, placeLiveBid } from "../../services/live-auctions.ts";
import { getVendorVerification, readVendorVerification, reviewVendorVerification, submitVendorVerification } from "../../services/vendor-verification.ts";

test("event review policy and vendor document approval are independent of EMD", async () => {
  const [client, adminUser, vendorUser] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { email: "client@example.test" }, include: { organizations: true } }),
    prisma.user.findUniqueOrThrow({ where: { email: "admin@example.test" } }),
    prisma.user.findUniqueOrThrow({ where: { email: "vendor@example.test" }, include: { organizations: true } }),
  ]);
  const admin = { ...adminUser, mustChangePassword: false };
  const vendor = { ...vendorUser, mustChangePassword: false };
  const clientOrganizationId = client.organizations[0].organizationId;
  const vendorOrganizationId = vendor.organizations.find(({ isPrimary }) => isPrimary)?.organizationId;
  assert.ok(vendorOrganizationId);
  const input: DraftAuctionInput = {
    clientOrganizationId, title: "Event approval policy", category: "Test", type: "FORWARD",
    visibility: "PRIVATE", participationType: "RESTRICTED", timezone: "Asia/Kolkata", currency: "INR",
    scheduledStartAt: new Date(Date.now() - 60_000), endAt: new Date(Date.now() + 600_000), bidStepAmount: 10,
    autoExtensionEnabled: false, emdRequired: true, emdAmount: 50, vendorDocumentRequired: true,
    items: [{ lotNumber: "1", name: "Lot 1", quantity: 1, unit: "kg", startingPrice: 100 }],
  };
  const ids: string[] = [];
  const create = async (options: Partial<DraftAuctionInput>) => {
    const { id } = await createDraftAuction(admin, { ...input, ...options });
    ids.push(id);
    return id;
  };
  try {
    const defaultEvent = await create({});
    await assert.rejects(submitAuctionForReview(admin, defaultEvent, true), /GMB approval is required/);
    await submitAuctionForReview(admin, defaultEvent);
    assert.equal((await prisma.auction.findUniqueOrThrow({ where: { id: defaultEvent } })).status, "SUBMITTED");

    const id = await create({ gmbApprovalRequired: false });
    await assert.rejects(submitAuctionForReview(vendor, id, true));
    await submitAuctionForReview(admin, id, true);
    const event = await prisma.auction.findUniqueOrThrow({ where: { id }, include: { items: true } });
    assert.equal(event.status, "APPROVED");
    assert.equal(event.approvedById, null);
    await updateEventBidPermissions(admin, id, { operation: "grant", vendorIds: [vendorOrganizationId], lotIds: null, reason: "", withdrawBids: false });
    await publishAuction(admin, id);

    const pdf = new File(["%PDF-1.7\n%%EOF"], "registration.pdf", { type: "application/pdf" });
    await assert.rejects(submitVendorVerification(admin, id, pdf));
    await submitVendorVerification(vendor, id, pdf);
    const first = await getVendorVerification(vendor, id);
    assert.ok(first?.verificationDocument);
    const revision = first.verificationDocument.updatedAt.toISOString();
    assert.ok(await readVendorVerification(admin, id, first.id, revision));
    assert.equal(await readVendorVerification(admin, defaultEvent, first.id, revision), null);
    await assert.rejects(reviewVendorVerification(vendor, id, first.id, revision, "approve", ""));
    await reviewVendorVerification(admin, id, first.id, revision, "reject", "The signature is missing.");
    await assert.rejects(reviewVendorVerification(admin, id, first.id, revision, "approve", ""));
    await submitVendorVerification(vendor, id, pdf);

    const document = (await getVendorVerification(vendor, id))?.verificationDocument;
    assert.ok(document);
    const [deposit] = (await listEmdRecords(vendor, { auctionId: id })).records;
    await updateEmdRecord(vendor, deposit.id, "submit", "TEST-DOCUMENT-001");
    await updateEmdRecord(admin, deposit.id, "verify");
    assert.equal(await getVendorBidRoom(vendor, id), null);
    await assert.rejects(placeLiveBid(vendor, id, event.items[0].id, "100"));
    await reviewVendorVerification(admin, id, first.id, document.updatedAt.toISOString(), "approve", "");
    assert.ok(await getVendorBidRoom(vendor, id));
    assert.ok(await placeLiveBid(vendor, id, event.items[0].id, "100"));
  } finally {
    for (const id of ids) {
      await prisma.auditLog.deleteMany({ where: { OR: [{ entityId: id }, { newValue: { path: ["auctionId"], equals: id } }] } });
      await prisma.paymentRecord.deleteMany({ where: { auctionId: id } });
      await prisma.auction.delete({ where: { id } });
    }
    await prisma.$disconnect();
  }
});
