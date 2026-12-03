import { roleHasPermission } from "../lib/permissions.ts";
import { prisma } from "../lib/prisma.ts";
import type { AuthenticatedUser } from "../types/auth.ts";
import { liveAuctionStatuses, lockAuction } from "./auction-live-state.ts";
import { assignedLotFilter } from "./event-bid-permissions.ts";
import { vendorOrganization } from "./vendor-participation.ts";

export class VendorVerificationError extends Error {}

const documentFields = { fileName: true, updatedAt: true, verifiedAt: true, rejectionReason: true } as const;

function canReview(actor: AuthenticatedUser) {
  return !actor.mustChangePassword && (actor.role === "ADMIN" || actor.role === "SUPER_ADMIN")
    && roleHasPermission(actor.role, "AUCTIONS:APPROVE");
}

function assertReviewer(actor: AuthenticatedUser) {
  if (!canReview(actor)) throw new VendorVerificationError("Event reviewer access is required.");
}

const openEvent = () => ({
  vendorDocumentRequired: true,
  status: { in: [...liveAuctionStatuses] },
  scheduledEndAt: { gt: new Date() },
});

export async function getVendorVerification(actor: AuthenticatedUser, auctionId: string) {
  const vendorOrganizationId = await vendorOrganization(actor);
  return prisma.vendorParticipation.findFirst({
    where: { auctionId, vendorOrganizationId, status: "APPROVED", auction: { vendorDocumentRequired: true } },
    select: {
      id: true,
      verificationDocument: { select: documentFields },
      auction: { select: { scheduledEndAt: true, status: true, items: {
        where: assignedLotFilter(vendorOrganizationId), take: 1, select: { id: true },
      } } },
    },
  });
}

export async function listVendorVerifications(actor: AuthenticatedUser, auctionId: string, page: number, pending: boolean) {
  assertReviewer(actor);
  return prisma.vendorParticipation.findMany({
    where: {
      auctionId, auction: { vendorDocumentRequired: true },
      ...(pending ? { status: "APPROVED", verificationDocument: { is: { verifiedAt: null, rejectionReason: null } } } : {}),
    },
    orderBy: [{ vendorOrganization: { legalName: "asc" } }, { id: "asc" }],
    skip: page * 25,
    take: 26,
    select: {
      id: true, status: true,
      vendorOrganization: { select: { displayName: true, legalName: true } },
      verificationDocument: { select: documentFields },
    },
  });
}

export async function submitVendorVerification(actor: AuthenticatedUser, auctionId: string, file: File) {
  const vendorOrganizationId = await vendorOrganization(actor);
  if (file.type !== "application/pdf" || !/\.pdf$/i.test(file.name) || file.size < 6 || file.size > 1024 * 1024) {
    throw new VendorVerificationError("Choose a PDF document of up to 1 MB.");
  }
  const contents = new Uint8Array(await file.arrayBuffer());
  if (new TextDecoder().decode(contents.subarray(0, 5)) !== "%PDF-") throw new VendorVerificationError("The file is not a valid PDF.");
  const fileName = file.name.replace(/[\p{Cc}\p{Cf}/\\]/gu, "_").slice(-160);

  await prisma.$transaction(async (tx) => {
    await lockAuction(tx, auctionId);
    const participation = await tx.vendorParticipation.findFirst({
      where: {
        auctionId, vendorOrganizationId, status: "APPROVED",
        auction: { ...openEvent(), items: { some: assignedLotFilter(vendorOrganizationId) } },
      },
      select: { id: true, verificationDocument: { select: documentFields } },
    });
    if (!participation) throw new VendorVerificationError("Your party needs an assigned lot in this published event.");
    if (participation.verificationDocument && !participation.verificationDocument.rejectionReason) {
      throw new VendorVerificationError("Your document has already been submitted.");
    }
    await tx.vendorVerificationDocument.upsert({
      where: { participationId: participation.id },
      create: { participationId: participation.id, fileName, contents },
      update: { fileName, contents, submittedAt: new Date(), verifiedAt: null, rejectionReason: null },
    });
    await tx.auditLog.create({ data: {
      actorUserId: actor.id, entityType: "VENDOR_PARTICIPATION", entityId: participation.id,
      action: "VENDOR_VERIFICATION_SUBMITTED", newValue: { auctionId, fileName },
    } });
  });
}

export async function reviewVendorVerification(actor: AuthenticatedUser, auctionId: string, participationId: string, updatedAt: string, decision: "approve" | "reject", reason: string) {
  assertReviewer(actor);
  const revision = new Date(updatedAt);
  const note = reason.trim();
  if (!Number.isFinite(revision.getTime()) || (decision === "reject" && (!note || note.length > 500))) {
    throw new VendorVerificationError("Provide a rejection reason up to 500 characters and check that the document is current.");
  }
  await prisma.$transaction(async (tx) => {
    await lockAuction(tx, auctionId);
    const update = await tx.vendorVerificationDocument.updateMany({
      where: {
        participationId, updatedAt: revision, verifiedAt: null, rejectionReason: null,
        participation: { auctionId, status: "APPROVED", auction: openEvent() },
      },
      data: decision === "approve" ? { verifiedAt: new Date() } : { rejectionReason: note },
    });
    if (update.count !== 1) throw new VendorVerificationError("This submission has changed or the event is closed. Refresh the page.");
    await tx.auditLog.create({ data: {
      actorUserId: actor.id, entityType: "VENDOR_PARTICIPATION", entityId: participationId,
      action: decision === "approve" ? "VENDOR_VERIFICATION_APPROVED" : "VENDOR_VERIFICATION_REJECTED",
      newValue: { auctionId, ...(decision === "reject" ? { reason: note } : {}) },
    } });
  });
}

export async function readVendorVerification(actor: AuthenticatedUser, auctionId: string, participationId: string, revision: string | null) {
  if (!revision) return null;
  const updatedAt = new Date(revision);
  if (!Number.isFinite(updatedAt.getTime())) return null;
  const vendorOrganizationId = canReview(actor) ? undefined : await vendorOrganization(actor);
  return prisma.vendorVerificationDocument.findFirst({
    where: { participationId, updatedAt, participation: { auctionId, vendorOrganizationId } },
    select: { contents: true },
  });
}
