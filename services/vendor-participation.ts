import { Prisma } from "@prisma/client";

import { roleHasPermission } from "../lib/permissions.ts";
import { prisma } from "../lib/prisma.ts";
import type { AuthenticatedUser } from "../types/auth.ts";
import { liveAuctionStatuses } from "./auction-live-state.ts";
import { assignedLotFilter } from "./event-bid-permissions.ts";

export class VendorParticipationError extends Error {}

export async function vendorOrganization(actor: AuthenticatedUser) {
  if (actor.role !== "VENDOR" || actor.mustChangePassword || !roleHasPermission(actor.role, "AUCTIONS:PARTICIPATE")) throw new VendorParticipationError("You are not allowed to participate in auctions.");
  const membership = await prisma.userOrganization.findFirst({ where: { userId: actor.id, isPrimary: true, organization: { type: "VENDOR", isActive: true } }, select: { organizationId: true } });
  if (!membership) throw new VendorParticipationError("Your active vendor organization is unavailable.");
  return membership.organizationId;
}

export type ParticipationEligibility = { allowed: boolean; canRequestParticipation: boolean; eligible: boolean; reason?: string; vendorOrganizationId?: string; participation?: { id: string; status: string; eligibilityStatus: string }; emdStatus?: string };

function approvedParticipation(vendorOrganizationId: string): Prisma.AuctionWhereInput {
  return { participations: { some: { vendorOrganizationId, status: "APPROVED" } } };
}

function vendorAuctionVisibility(vendorOrganizationId: string): Prisma.AuctionWhereInput {
  return {
    status: { in: [...liveAuctionStatuses] },
    OR: [{ status: "PUBLISHED", visibility: "PUBLIC" }, approvedParticipation(vendorOrganizationId)],
  };
}

export async function getVendorAuctionEligibility(actor: AuthenticatedUser, auctionId: string, now = new Date()): Promise<ParticipationEligibility> {
  let vendorOrganizationId: string;
  try { vendorOrganizationId = await vendorOrganization(actor); } catch (error) { return { allowed: false, canRequestParticipation: false, eligible: false, reason: error instanceof VendorParticipationError ? error.message : "Participation is unavailable." }; }
  const auction = await prisma.auction.findFirst({
    where: { id: auctionId, ...vendorAuctionVisibility(vendorOrganizationId) },
    select: {
      status: true, visibility: true, participationType: true, participationDeadlineAt: true, scheduledStartAt: true, emdRequired: true, vendorDocumentRequired: true,
      items: { where: assignedLotFilter(vendorOrganizationId), select: { id: true }, take: 1 },
      participations: { where: { vendorOrganizationId }, select: { id: true, status: true, eligibilityStatus: true, emdRecords: { select: { status: true } }, verificationDocument: { select: { verifiedAt: true } } } },
    },
  });
  if (!auction) return { allowed: false, canRequestParticipation: false, eligible: false, reason: "This auction is not available for participation.", vendorOrganizationId };
  const participation = auction.participations[0];
  if (participation) {
    const emdStatus = participation.emdRecords[0]?.status ?? (auction.emdRequired ? "PENDING" : "NOT_REQUIRED");
    const eligible = participation.status === "APPROVED" && participation.eligibilityStatus === "ELIGIBLE" && auction.items.length > 0
      && (!auction.emdRequired || emdStatus === "VERIFIED")
      && (!auction.vendorDocumentRequired || Boolean(participation.verificationDocument?.verifiedAt));
    let reason = "Participation is awaiting approval.";
    if (participation.status === "REJECTED") {
      reason = "Participation was rejected.";
    } else if (participation.status === "WITHDRAWN") {
      reason = "Your bidding access for this event was withdrawn.";
    } else if (participation.status === "APPROVED" && !auction.items.length) {
      reason = "You do not currently have access to any lots in this event.";
    } else if (eligible) {
      reason = "You are eligible to bid when the auction opens.";
    } else if (participation.status === "APPROVED" && auction.vendorDocumentRequired && !participation.verificationDocument?.verifiedAt) {
      reason = "Vendor document verification is required before bidding.";
    } else if (participation.status === "APPROVED" && auction.emdRequired) {
      const depositMessages: Record<string, string> = {
        PENDING: "Participation approved. Submit your deposit reference under Payments.",
        SUBMITTED: "Your deposit is awaiting verification.",
        REJECTED: "Your deposit was rejected. Check Payments for the reason and submit a corrected reference.",
        REFUNDED: "Your deposit was refunded.",
      };
      reason = depositMessages[emdStatus] ?? "Deposit verification is required to bid.";
    }
    return { allowed: false, canRequestParticipation: false, eligible, reason, vendorOrganizationId, participation, emdStatus };
  }
  if (auction.participationType !== "OPEN" || auction.status !== "PUBLISHED" || auction.visibility !== "PUBLIC") return { allowed: false, canRequestParticipation: false, eligible: false, reason: "This auction is not open for new participation requests.", vendorOrganizationId };
  if (auction.participationDeadlineAt && auction.participationDeadlineAt <= now) return { allowed: false, canRequestParticipation: false, eligible: false, reason: "The participation deadline has passed.", vendorOrganizationId };
  if (auction.scheduledStartAt <= now) return { allowed: false, canRequestParticipation: false, eligible: false, reason: "The participation window is closed.", vendorOrganizationId };
  return { allowed: true, canRequestParticipation: true, eligible: false, vendorOrganizationId };
}

export async function createVendorParticipation(actor: AuthenticatedUser, auctionId: string) {
  const eligibility = await getVendorAuctionEligibility(actor, auctionId);
  if (!eligibility.canRequestParticipation || !eligibility.vendorOrganizationId) throw new VendorParticipationError(eligibility.reason ?? "Participation is unavailable.");
  try {
    return await prisma.$transaction(async (tx) => {
      const participation = await tx.vendorParticipation.create({ data: { auctionId, vendorOrganizationId: eligibility.vendorOrganizationId!, status: "SUBMITTED", eligibilityStatus: "PENDING", appliedAt: new Date(), submittedAt: new Date() } });
      await tx.auditLog.create({ data: { actorUserId: actor.id, action: "VENDOR_PARTICIPATION_REQUESTED", entityType: "VENDOR_PARTICIPATION", entityId: participation.id, newValue: { auctionId, vendorOrganizationId: eligibility.vendorOrganizationId, status: "SUBMITTED", eligibilityStatus: "PENDING" } } });
      return participation;
    });
  } catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new VendorParticipationError("Participation has already been requested."); throw error; }
}

export async function getVendorDiscoverableAuctions(actor: AuthenticatedUser) {
  const organizationId = await vendorOrganization(actor);
  const now = new Date();
  return prisma.auction.findMany({
    where: {
      scheduledEndAt: { gt: now },
      OR: [
        {
          status: "PUBLISHED", visibility: "PUBLIC", participationType: "OPEN", scheduledStartAt: { gt: now },
          OR: [{ participationDeadlineAt: null }, { participationDeadlineAt: { gt: now } }],
        },
        { status: { in: [...liveAuctionStatuses] }, ...approvedParticipation(organizationId), items: { some: assignedLotFilter(organizationId) } },
      ],
    },
    orderBy: [{ scheduledStartAt: "asc" }, { id: "asc" }], take: 100,
    select: {
      id: true, auctionNumber: true, title: true, type: true, scheduledStartAt: true, scheduledEndAt: true, timezone: true,
      currency: true, emdRequired: true, emdAmount: true, vendorDocumentRequired: true,
      participations: { where: { vendorOrganizationId: organizationId }, select: {
        status: true, eligibilityStatus: true, emdRecords: { select: { status: true } },
        verificationDocument: { select: { verifiedAt: true } },
      } },
    },
  });
}

export async function getVendorAuctionView(actor: AuthenticatedUser, auctionId: string) {
  const eligibility = await getVendorAuctionEligibility(actor, auctionId);
  const { vendorOrganizationId } = eligibility;
  if (!vendorOrganizationId) return null;
  const auction = await prisma.auction.findFirst({
    where: { id: auctionId, ...vendorAuctionVisibility(vendorOrganizationId) },
    select: {
      id: true, auctionNumber: true, title: true, description: true, type: true, visibility: true,
      scheduledStartAt: true, scheduledEndAt: true, timezone: true, currency: true, bidDirection: true, bidStepAmount: true,
      participationType: true, emdRequired: true, emdAmount: true, emdCurrency: true, vendorDocumentRequired: true,
      items: {
        where: eligibility.participation?.status === "APPROVED" ? assignedLotFilter(vendorOrganizationId)
          : { status: "ACTIVE", auction: { visibility: "PUBLIC", participationType: "OPEN" } },
        orderBy: { lotNumber: "asc" }, select: { id: true, lotNumber: true, name: true, description: true, quantity: true, unit: true, startingPrice: true },
      },
      documents: { where: { access: "PUBLIC", auction: { visibility: "PUBLIC" } }, select: { id: true, name: true, fileName: true } },
      media: { where: { access: "PUBLIC", auction: { visibility: "PUBLIC" } }, select: { id: true, fileName: true, type: true } },
    },
  });
  if (!auction) return null;
  return { auction, eligibility };
}
