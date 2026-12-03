import type { Prisma } from "@prisma/client";

import { roleHasPermission } from "../lib/permissions.ts";
import { prisma } from "../lib/prisma.ts";
import type { AuthenticatedUser } from "../types/auth.ts";
import { liveAuctionStatuses, lockAuction } from "./auction-live-state.ts";

export class EventBidPermissionError extends Error {}

export const acceptedBidStatuses = ["SUBMITTED", "ACCEPTED"] as const;

export function assignedLotFilter(vendorOrganizationId: string): Prisma.AuctionItemWhereInput {
  return {
    status: "ACTIVE",
    OR: [
      { bidPermissions: { some: { allowed: true, participation: { vendorOrganizationId, status: "APPROVED" } } } },
      {
        auction: { participations: { some: { vendorOrganizationId, status: "APPROVED", allLotsAllowed: true } } },
        bidPermissions: { none: { allowed: false, participation: { vendorOrganizationId } } },
      },
    ],
  };
}

function assertEventManager(actor: AuthenticatedUser) {
  if ((actor.role !== "ADMIN" && actor.role !== "SUPER_ADMIN") || actor.mustChangePassword
    || !roleHasPermission(actor.role, "AUCTIONS:MANAGE")) {
    throw new EventBidPermissionError("You do not have permission to manage event bidders.");
  }
}

const auctionFields = {
  id: true, auctionNumber: true, title: true, type: true, status: true, timezone: true,
  scheduledEndAt: true, emdRequired: true, emdAmount: true, emdCurrency: true,
} satisfies Prisma.AuctionSelect;

function canEditEvent(auction: { type: string; status: string; scheduledEndAt: Date }) {
  return auction.type !== "RANK" && ["APPROVED", ...liveAuctionStatuses].some((status) => status === auction.status)
    && auction.scheduledEndAt.getTime() > Date.now();
}

export async function getEventBidPermissions(actor: AuthenticatedUser, auctionId: string) {
  assertEventManager(actor);
  const auction = await prisma.auction.findUnique({ where: { id: auctionId }, select: auctionFields });
  if (!auction) return null;

  const [lots, vendors, history] = await Promise.all([
    prisma.auctionItem.findMany({
      where: { auctionId, status: "ACTIVE" },
      orderBy: [{ lotNumber: "asc" }, { id: "asc" }],
      select: { id: true, lotNumber: true, name: true },
    }),
    prisma.organization.findMany({
      where: { type: "VENDOR", OR: [{ isActive: true }, { vendorParticipations: { some: { auctionId } } }] },
      orderBy: [{ legalName: "asc" }, { id: "asc" }],
      select: {
        id: true, legalName: true, displayName: true, email: true, registrationReference: true, isActive: true,
        vendorParticipations: {
          where: { auctionId },
          select: { status: true, allLotsAllowed: true, lotBidPermissions: { select: { auctionItemId: true, allowed: true } } },
        },
        emdRecords: { where: { auctionId }, select: { status: true } },
      },
    }),
    prisma.auditLog.findMany({
      where: { entityType: "AUCTION", entityId: auctionId, action: { in: ["EVENT_BID_ACCESS_GRANTED", "EVENT_BID_ACCESS_REVOKED"] } },
      select: { id: true, action: true, createdAt: true, newValue: true, actor: { select: { name: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 20,
    }),
  ]);

  const activeLots = new Set(lots.map(({ id }) => id));
  return {
    id: auction.id, auctionNumber: auction.auctionNumber, title: auction.title, timezone: auction.timezone, emdRequired: auction.emdRequired,
    editable: canEditEvent(auction), lots,
    vendors: vendors.map(({ vendorParticipations, emdRecords, ...vendor }) => {
      const participation = vendorParticipations[0];
      const overrides = participation?.lotBidPermissions.filter(({ auctionItemId }) => activeLots.has(auctionItemId)) ?? [];
      const allLotsAllowed = participation?.allLotsAllowed ?? false;
      const approved = participation?.status === "APPROVED";
      return {
        ...vendor, status: participation?.status ?? "UNASSIGNED", allLotsAllowed, overrides,
        allowedLotCount: approved
          ? (allLotsAllowed ? lots.length - overrides.filter(({ allowed }) => !allowed).length : overrides.filter(({ allowed }) => allowed).length)
          : 0,
        emdStatus: auction.emdRequired ? emdRecords[0]?.status ?? "PENDING" : "NOT_REQUIRED",
      };
    }),
    history,
  };
}

export type EventBidPermissions = NonNullable<Awaited<ReturnType<typeof getEventBidPermissions>>>;

export type UpdateEventBidPermissions = {
  operation: "grant" | "revoke";
  vendorIds: string[];
  lotIds: string[] | null;
  reason: string;
  withdrawBids: boolean;
};

export async function updateEventBidPermissions(actor: AuthenticatedUser, auctionId: string, input: UpdateEventBidPermissions) {
  assertEventManager(actor);
  const vendorIds = [...new Set(input.vendorIds)];
  const lotIds = input.lotIds === null ? null : [...new Set(input.lotIds)];
  const granting = input.operation === "grant";
  const reason = input.reason.trim();
  if (!vendorIds.length || vendorIds.length > 1_000 || (lotIds && (!lotIds.length || lotIds.length > 1_000))) {
    throw new EventBidPermissionError("Select up to 1,000 parties and up to 1,000 lots, or use the entire event option.");
  }
  if (reason.length > 500) throw new EventBidPermissionError("Enter a reason of up to 500 characters.");
  if (!granting && !reason) {
    throw new EventBidPermissionError("Enter a reason of up to 500 characters to withdraw access.");
  }

  return prisma.$transaction(async (tx) => {
    await lockAuction(tx, auctionId);
    const auction = await tx.auction.findUnique({ where: { id: auctionId }, select: auctionFields });
    if (!auction || !canEditEvent(auction)) {
      throw new EventBidPermissionError("Bid access can be changed on approved forward or reverse events before they end.");
    }
    const vendors = await tx.organization.findMany({
      where: { id: { in: vendorIds }, type: "VENDOR", ...(granting ? { isActive: true } : {}) },
      select: {
        id: true, vendorParticipations: { where: { auctionId }, select: { id: true, status: true, allLotsAllowed: true } },
        emdRecords: { where: { auctionId }, select: { id: true, participationId: true, status: true } },
      },
    });
    if (vendors.length !== vendorIds.length) throw new EventBidPermissionError("One or more selected parties cannot be updated. Refresh the list.");
    if (lotIds && await tx.auctionItem.count({ where: { id: { in: lotIds }, auctionId, status: "ACTIVE" } }) !== lotIds.length) {
      throw new EventBidPermissionError("One or more selected lots are unavailable in this event. Refresh the list.");
    }

    if (granting) {
      const now = new Date();
      await tx.vendorParticipation.createMany({
        data: vendors.filter(({ vendorParticipations }) => !vendorParticipations.length).map(({ id }) => ({
          auctionId, vendorOrganizationId: id, status: "APPROVED", allLotsAllowed: lotIds === null,
          eligibilityStatus: auction.emdRequired ? "PENDING" : "ELIGIBLE", approvedAt: now, reviewedById: actor.id,
        })),
      });
      const eligibleVendors = auction.emdRequired
        ? vendors.filter(({ emdRecords }) => emdRecords[0]?.status === "VERIFIED").map(({ id }) => id)
        : vendorIds;
      const eligible = new Set(eligibleVendors);
      for (const [ids, eligibilityStatus] of [
        [vendorIds.filter((id) => !eligible.has(id)), "PENDING"], [eligibleVendors, "ELIGIBLE"],
      ] as const) {
        if (!ids.length) continue;
        await tx.vendorParticipation.updateMany({
          where: { auctionId, vendorOrganizationId: { in: ids } },
          data: { status: "APPROVED", eligibilityStatus, approvedAt: now, reviewedById: actor.id, rejectedAt: null, reviewNote: null },
        });
      }
    }

    const participations = await tx.vendorParticipation.findMany({
      where: { auctionId, vendorOrganizationId: { in: vendorIds } },
      select: { id: true, vendorOrganizationId: true, status: true, allLotsAllowed: true },
    });
    const participationIds = participations.map(({ id }) => id);
    if (granting && auction.emdRequired) {
      const participationByVendor = new Map(participations.map((row) => [row.vendorOrganizationId, row.id]));
      await tx.emdRecord.createMany({
        data: vendors.filter(({ emdRecords }) => !emdRecords.length).map(({ id }) => ({
          auctionId, vendorOrganizationId: id, participationId: participationByVendor.get(id),
          required: true, amount: auction.emdAmount, currency: auction.emdCurrency, status: "PENDING",
        })),
      });
      for (const { id, emdRecords: [record] } of vendors) {
        const participationId = participationByVendor.get(id);
        if (record && record.participationId !== participationId) {
          await tx.emdRecord.update({ where: { id: record.id }, data: { participationId } });
        }
      }
    }

    if (lotIds === null) {
      await tx.vendorParticipation.updateMany({
        where: { id: { in: participationIds } },
        data: granting ? { allLotsAllowed: true } : {
          allLotsAllowed: false, status: "WITHDRAWN", eligibilityStatus: "INELIGIBLE", reviewedById: actor.id, reviewNote: reason,
        },
      });
    } else if (granting) {
      const restarted = vendors.flatMap(({ vendorParticipations: [row] }) => row && row.status !== "APPROVED" ? [row.id] : []);
      await tx.vendorParticipation.updateMany({ where: { id: { in: restarted } }, data: { allLotsAllowed: false } });
      await tx.lotBidPermission.deleteMany({ where: { participationId: { in: restarted } } });
      const restartedIds = new Set(restarted);
      for (const row of participations) if (restartedIds.has(row.id)) row.allLotsAllowed = false;
    }

    await tx.lotBidPermission.deleteMany({
      where: { participationId: { in: participationIds }, ...(lotIds ? { auctionItemId: { in: lotIds } } : {}) },
    });
    if (lotIds) {
      const overrides = participations.filter((row) => row.status === "APPROVED" && row.allLotsAllowed !== granting);
      const perBatch = Math.max(1, Math.floor(5_000 / lotIds.length));
      for (let start = 0; start < overrides.length; start += perBatch) {
        await tx.lotBidPermission.createMany({
          data: overrides.slice(start, start + perBatch).flatMap(({ id }) => lotIds.map((auctionItemId) => ({
            auctionItemId, participationId: id, allowed: granting,
          }))),
        });
      }
    }

    let withdrawnBidCount = 0;
    if (!granting) {
      await tx.proxyBidLimit.deleteMany({
        where: { vendorOrganizationId: { in: vendorIds }, auctionItem: { auctionId }, ...(lotIds ? { auctionItemId: { in: lotIds } } : {}) },
      });
      if (input.withdrawBids) {
        const result = await tx.bid.updateMany({
          where: { auctionId, vendorOrganizationId: { in: vendorIds }, status: { in: [...acceptedBidStatuses] }, ...(lotIds ? { auctionItemId: { in: lotIds } } : {}) },
          data: { status: "WITHDRAWN" },
        });
        withdrawnBidCount = result.count;
      }
    }
    await tx.auditLog.create({ data: {
      actorUserId: actor.id, entityType: "AUCTION", entityId: auctionId,
      action: granting ? "EVENT_BID_ACCESS_GRANTED" : "EVENT_BID_ACCESS_REVOKED",
      newValue: { auctionId, vendorIds, lotIds, reason, withdrawnBidCount },
    } });
    return { partyCount: granting ? vendorIds.length : participationIds.length, withdrawnBidCount };
  }, { timeout: 30_000 });
}
