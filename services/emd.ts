import { Prisma } from "@prisma/client";

import { roleHasPermission } from "../lib/permissions.ts";
import { prisma } from "../lib/prisma.ts";
import type { AuthenticatedUser } from "../types/auth.ts";
import { liveAuctionStatuses, lockAuction } from "./auction-live-state.ts";
import { assignedLotFilter } from "./event-bid-permissions.ts";

export class EmdError extends Error {}

const workflowStatuses = ["PENDING", "SUBMITTED", "VERIFIED", "REJECTED", "REFUNDED"] as const;
const refundAuctionStatuses = ["CANCELLED", "RESULT_DECLARED", "COMPLETED"] as const;

function isReviewer(actor: AuthenticatedUser) {
  return (actor.role === "ADMIN" || actor.role === "SUPER_ADMIN")
    && !actor.mustChangePassword && roleHasPermission(actor.role, "PAYMENTS:UPDATE");
}

async function getVendorOrganization(actor: AuthenticatedUser) {
  if (actor.role !== "VENDOR" || actor.mustChangePassword || !roleHasPermission(actor.role, "PAYMENTS:VIEW")) {
    throw new EmdError("You do not have access to vendor deposits.");
  }
  const membership = await prisma.userOrganization.findFirst({
    where: { userId: actor.id, isPrimary: true, organization: { type: "VENDOR", isActive: true } },
    select: { organizationId: true },
  });
  if (!membership) throw new EmdError("Your active vendor organization is unavailable.");
  return membership.organizationId;
}

export function parseEmdStatus(value: string | undefined) {
  return workflowStatuses.find((status) => status === value);
}

export async function listEmdRecords(actor: AuthenticatedUser, filters: {
  auctionId?: string;
  status?: (typeof workflowStatuses)[number];
  offset?: number;
  limit?: number;
} = {}) {
  const admin = isReviewer(actor);
  const vendorOrganizationId = admin ? undefined : await getVendorOrganization(actor);
  const where = {
    required: true, vendorOrganizationId, auctionId: filters.auctionId, status: filters.status,
  } satisfies Prisma.EmdRecordWhereInput;
  const now = new Date();

  const [records, counts] = await Promise.all([
    prisma.emdRecord.findMany({
      where, skip: filters.offset, take: filters.limit ?? 51,
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      select: {
        id: true, amount: true, currency: true, status: true, paymentReference: true,
        submittedAt: true, verifiedAt: true, rejectedAt: true,
        auction: {
          select: {
            id: true, auctionNumber: true, title: true, type: true, status: true, timezone: true, currency: true,
            scheduledEndAt: true, securityDepositRequirement: true,
            items: vendorOrganizationId ? { where: emdLotFilter(vendorOrganizationId, now), select: { id: true }, take: 1 } : false,
          },
        },
        vendorOrganization: { select: { legalName: true, displayName: true } },
        participation: { select: { status: true } },
        reviewedBy: { select: { name: true } },
        paymentRecords: {
          where: { type: "EMD", status: "REFUNDED" },
          orderBy: { recordedAt: "desc" }, take: 1,
          select: { referenceIdentifier: true, recordedAt: true },
        },
      },
    }),
    prisma.emdRecord.groupBy({
      by: ["status"], where: { ...where, status: undefined }, _count: { _all: true },
    }),
  ]);
  const rejectedIds = records.filter(({ status }) => status === "REJECTED").map(({ id }) => id);
  const rejections = rejectedIds.length ? await prisma.auditLog.findMany({
    where: { entityType: "EMD_RECORD", action: "EMD_REJECTED", entityId: { in: rejectedIds } },
    orderBy: { createdAt: "desc" }, distinct: ["entityId"],
    select: { entityId: true, newValue: true },
  }) : [];
  const reasons = new Map(rejections.map(({ entityId, newValue }) => [
    entityId,
    newValue && typeof newValue === "object" && "reason" in newValue && typeof newValue.reason === "string"
      ? newValue.reason : null,
  ]));
  return {
    counts: Object.fromEntries(counts.map(({ status, _count }) => [status, _count._all])),
    records: records.map(({ auction, ...record }) => {
      const { securityDepositRequirement, items, ...event } = auction;
      const hasAccess = record.participation?.status === "APPROVED" && Boolean(items?.length);
      const open = depositWindowOpen(event, now);
      const canSubmit = !admin && hasAccess && open && Boolean(record.amount?.gt(0)) && (record.status === "PENDING" || record.status === "REJECTED");
      return {
        ...record,
        auction: event,
        canSubmit,
        paymentInstructions: canSubmit && event.type !== "RANK" ? securityDepositRequirement : null,
        submissionUnavailable: admin || canSubmit || (record.status !== "PENDING" && record.status !== "REJECTED") ? undefined
          : !hasAccess ? "This deposit requires an active lot assignment. Contact the event organizer."
            : event.status === "APPROVED" ? "Deposit submission opens when the event is published."
              : !open ? "Deposit submission is closed for this event." : "The organizer needs to confirm the deposit amount.",
        rejectionReason: reasons.get(record.id),
        canRefund: record.status === "VERIFIED" && refundAllowed(event.status, event.scheduledEndAt),
      };
    }),
  };
}

function depositWindowOpen(auction: { status: string; scheduledEndAt: Date }, now: Date) {
  return liveAuctionStatuses.some((status) => status === auction.status) && auction.scheduledEndAt > now;
}

function emdLotFilter(vendorOrganizationId: string, now: Date): Prisma.AuctionItemWhereInput {
  return { AND: [assignedLotFilter(vendorOrganizationId), { OR: [{ biddingEndsAt: null }, { biddingEndsAt: { gt: now } }] }] };
}

export async function updateEmdInstructions(actor: AuthenticatedUser, auctionId: string, instructions: string) {
  if (!isReviewer(actor) || !roleHasPermission(actor.role, "AUCTIONS:MANAGE")) throw new EmdError("Only payment administrators can edit EMD instructions.");
  const value = instructions.trim();
  if (value.length > 2_000) throw new EmdError("Keep the payment instructions to 2,000 characters or fewer.");
  return prisma.$transaction(async (tx) => {
    await lockAuction(tx, auctionId);
    const now = new Date();
    const result = await tx.auction.updateMany({
      where: {
        id: auctionId, type: { in: ["FORWARD", "REVERSE"] }, emdRequired: true,
        status: { in: ["DRAFT", "SUBMITTED", "UNDER_REVIEW", "APPROVED", ...liveAuctionStatuses] }, scheduledEndAt: { gt: now },
      },
      data: { securityDepositRequirement: value || null, updatedById: actor.id },
    });
    if (!result.count) throw new EmdError("This event is unavailable for EMD instruction updates.");
    await tx.auditLog.create({ data: {
      actorUserId: actor.id, action: "EMD_INSTRUCTIONS_UPDATED", entityType: "AUCTION", entityId: auctionId,
      newValue: { configured: Boolean(value) },
    } });
  });
}

function refundAllowed(auctionStatus: string, endsAt: Date) {
  return refundAuctionStatuses.some((status) => status === auctionStatus)
    && (auctionStatus === "CANCELLED" || endsAt <= new Date());
}

export type EmdCommand = "submit" | "verify" | "reject" | "refund";

export async function updateEmdRecord(actor: AuthenticatedUser, id: string, command: EmdCommand, detail = "") {
  const vendorOrganizationId = command === "submit" ? await getVendorOrganization(actor) : undefined;
  if (command !== "submit" && !isReviewer(actor)) throw new EmdError("Only payment administrators can review or record refunds.");
  const value = detail.trim();
  if ((command === "submit" || command === "refund") && !/^[\p{L}\p{N}][\p{L}\p{N} ._/-]{2,79}$/u.test(value)) {
    throw new EmdError("Enter a transfer reference between 3 and 80 characters.");
  }
  if (command === "reject" && (!value || value.length > 500)) {
    throw new EmdError("Enter a rejection reason of up to 500 characters.");
  }
  const location = await prisma.emdRecord.findFirst({
    where: { id, vendorOrganizationId, required: true }, select: { auctionId: true },
  });
  if (!location) throw new EmdError("This EMD record is unavailable.");

  return prisma.$transaction(async (tx) => {
    // Share the auction lock with bid placement and result declaration.
    await lockAuction(tx, location.auctionId);
    const record = await tx.emdRecord.findFirst({
      where: { id, vendorOrganizationId, required: true },
      include: { auction: { select: { status: true, scheduledEndAt: true, currency: true } }, participation: { select: { id: true, status: true } } },
    });
    if (!record || !record.amount?.gt(0)) throw new EmdError("This EMD record has no valid deposit amount.");
    const now = new Date();
    const nextStatus = { submit: "SUBMITTED", verify: "VERIFIED", reject: "REJECTED", refund: "REFUNDED" } as const;
    let update: Prisma.EmdRecordUpdateInput = { status: nextStatus[command] };
    let eligibility: "PENDING" | "ELIGIBLE" | "INELIGIBLE";
    if (command === "refund") {
      if (record.status !== "VERIFIED" || !refundAllowed(record.auction.status, record.auction.scheduledEndAt)) {
        throw new EmdError("A verified EMD refund can be recorded after cancellation or final results.");
      }
      update = { ...update, reviewedBy: { connect: { id: actor.id } } };
      eligibility = "INELIGIBLE";
    } else {
      if (record.participation?.status !== "APPROVED" || !depositWindowOpen(record.auction, now)) {
        throw new EmdError("An approved participation in an open auction is required.");
      }
      if (command === "submit") {
        if (!vendorOrganizationId || !await tx.auctionItem.findFirst({
          where: { auctionId: record.auctionId, ...emdLotFilter(vendorOrganizationId, now) }, select: { id: true },
        })) throw new EmdError("Your party needs access to at least one lot before submitting a deposit.");
        if (record.status !== "PENDING" && record.status !== "REJECTED") throw new EmdError("This deposit has already been submitted.");
        const used = await tx.emdRecord.findFirst({
          where: { auctionId: record.auctionId, id: { not: id }, paymentReference: { equals: value, mode: "insensitive" }, status: { in: ["SUBMITTED", "VERIFIED", "REFUNDED"] } },
          select: { id: true },
        });
        if (used) throw new EmdError("That transfer reference is in use for this auction.");
        update = { ...update, paymentReference: value, submittedAt: now, rejectedAt: null, reviewedBy: { disconnect: true } };
        eligibility = "PENDING";
      } else {
        if (record.status !== "SUBMITTED" || !record.paymentReference) throw new EmdError("A submitted transfer reference is required before review.");
        update = {
          ...update, verifiedAt: command === "verify" ? now : undefined,
          rejectedAt: command === "reject" ? now : null, reviewedBy: { connect: { id: actor.id } },
        };
        eligibility = command === "verify" ? "ELIGIBLE" : "INELIGIBLE";
      }
    }
    await tx.emdRecord.update({ where: { id }, data: update });
    if (record.participation) {
      await tx.vendorParticipation.update({ where: { id: record.participation.id }, data: { eligibilityStatus: eligibility } });
    }
    if (command === "verify" || command === "refund") {
      await tx.paymentRecord.create({
        data: {
          type: "EMD", status: nextStatus[command], amount: record.amount, currency: record.currency ?? record.auction.currency,
          auctionId: record.auctionId, vendorOrganizationId: record.vendorOrganizationId, emdRecordId: id,
          referenceIdentifier: command === "refund" ? value : record.paymentReference, recordedAt: now,
        },
      });
    }
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id, entityType: "EMD_RECORD", entityId: id, action: `EMD_${nextStatus[command]}`,
        oldValue: { status: record.status },
        newValue: { auctionId: record.auctionId, status: nextStatus[command], ...(command === "reject" ? { reason: value } : {}) },
      },
    });
    return nextStatus[command];
  });
}
