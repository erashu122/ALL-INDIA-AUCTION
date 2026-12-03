import type { Prisma } from "@prisma/client";

import { roleHasPermission } from "../lib/permissions.ts";
import { prisma } from "../lib/prisma.ts";
import type { AuthenticatedUser } from "../types/auth.ts";
import { effectiveLotDeadline, extendLotDeadlines, liveAuctionStatuses, liveNotice, lockAuction, noticeActions } from "./auction-live-state.ts";
import { LiveAuctionError } from "./live-auctions.ts";

const roomWhere = {
  type: { in: ["FORWARD", "REVERSE"] },
  status: { in: [...liveAuctionStatuses, "CLOSED", "RESULT_DECLARED", "COMPLETED"] },
} satisfies Prisma.AuctionWhereInput;

function assertAdmin(actor: AuthenticatedUser, permission: "AUCTIONS:MANAGE" | "AUCTIONS:EXTEND") {
  if ((actor.role !== "ADMIN" && actor.role !== "SUPER_ADMIN")
    || actor.mustChangePassword || !roleHasPermission(actor.role, permission)) {
    throw new LiveAuctionError("This auction control is restricted to administrators.");
  }
}

export async function listAdminLiveAuctions(actor: AuthenticatedUser) {
  assertAdmin(actor, "AUCTIONS:MANAGE");
  const select = {
    id: true, auctionNumber: true, title: true, type: true, status: true, timezone: true,
    scheduledStartAt: true, scheduledEndAt: true, _count: { select: { items: { where: { status: "ACTIVE" } }, bids: true } },
  } satisfies Prisma.AuctionSelect;
  const now = new Date();
  const [open, upcoming, ended] = await Promise.all([
    prisma.auction.findMany({
      where: { ...roomWhere, status: { in: [...liveAuctionStatuses] }, scheduledStartAt: { lte: now }, scheduledEndAt: { gt: now } },
      select, orderBy: { scheduledEndAt: "asc" }, take: 100,
    }),
    prisma.auction.findMany({
      where: { ...roomWhere, status: { in: [...liveAuctionStatuses] }, scheduledStartAt: { gt: now } },
      select, orderBy: { scheduledStartAt: "asc" }, take: 100,
    }),
    prisma.auction.findMany({
      where: { ...roomWhere, status: { in: [...liveAuctionStatuses, "CLOSED"] }, scheduledEndAt: { lte: now } },
      select, orderBy: { scheduledEndAt: "desc" }, take: 100,
    }),
  ]);
  return { open, upcoming, ended };
}

export async function getAdminLiveAuction(actor: AuthenticatedUser, auctionId: string) {
  assertAdmin(actor, "AUCTIONS:MANAGE");
  const auction = await prisma.auction.findFirst({
    where: { id: auctionId, ...roomWhere },
    select: {
      id: true, auctionNumber: true, title: true, type: true, status: true, currency: true, timezone: true,
      scheduledStartAt: true, scheduledEndAt: true,
      _count: { select: { bids: true, participations: { where: { status: "APPROVED", eligibilityStatus: "ELIGIBLE" } } } },
      items: {
        where: { status: "ACTIVE" }, orderBy: { lotNumber: "asc" },
        select: { id: true, lotNumber: true, name: true, biddingEndsAt: true, _count: { select: { bids: true } } },
      },
      bids: {
        take: 10, orderBy: { sequenceNumber: "desc" },
        select: {
          id: true, sequenceNumber: true, amount: true, submittedAt: true, status: true,
          auctionItem: { select: { lotNumber: true, name: true } },
          vendorOrganization: { select: { legalName: true, displayName: true } },
        },
      },
    },
  });
  if (!auction) return null;

  const events = await prisma.auditLog.findMany({
    where: {
      entityId: auctionId, entityType: "AUCTION",
      action: { in: [...noticeActions, "LIVE_AUCTION_EXTENDED", "LIVE_LOTS_EXTENDED"] },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 12,
    select: { id: true, action: true, createdAt: true, actor: { select: { name: true } }, newValue: true },
  });
  // The latest notice can be older than the visible activity window.
  const recentNotice = events.find(({ action }) => action === noticeActions[0] || action === noticeActions[1]);
  const latestNotice = recentNotice ?? await prisma.auditLog.findFirst({
    where: { entityId: auctionId, entityType: "AUCTION", action: { in: [...noticeActions] } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, action: true, createdAt: true, newValue: true },
  });
  return {
    ...auction,
    notice: liveNotice(latestNotice ?? undefined), events,
    items: auction.items.map(({ biddingEndsAt, ...lot }) => ({
      ...lot, endsAt: effectiveLotDeadline(biddingEndsAt, auction.scheduledEndAt),
    })),
  };
}

export type LiveControlCommand =
  | { type: "extend"; lotIds: string[]; minutes: number; reason: string }
  | { type: "notice"; message: string }
  | { type: "clear-notice" };

const maxExtensionMinutes = 1440;

export async function updateAdminLiveAuction(actor: AuthenticatedUser, auctionId: string, command: LiveControlCommand, requestId?: string) {
  assertAdmin(actor, command.type === "extend" ? "AUCTIONS:EXTEND" : "AUCTIONS:MANAGE");
  const reason = command.type === "extend" ? command.reason.trim() : "";
  const message = command.type === "notice" ? command.message.trim() : "";
  if (command.type === "extend" && (!Number.isInteger(command.minutes) || command.minutes < 1 || command.minutes > maxExtensionMinutes
    || !command.lotIds.length || !reason || reason.length > 300)) {
    throw new LiveAuctionError("Select at least one lot, enter 1–1440 minutes, and provide a reason.");
  }
  if (command.type === "notice" && (!message || message.length > 500)) {
    throw new LiveAuctionError("Enter an announcement of up to 500 characters.");
  }

  return prisma.$transaction(async (tx) => {
    await lockAuction(tx, auctionId);
    const eventId = requestId ? `live-control:${actor.id}:${auctionId}:${requestId}` : undefined;
    if (eventId && await tx.auditLog.findUnique({ where: { id: eventId }, select: { id: true } })) return;
    const auction = await tx.auction.findFirst({
      where: { id: auctionId, ...roomWhere, status: { in: [...liveAuctionStatuses] } },
      select: { scheduledStartAt: true, scheduledEndAt: true },
    });
    const now = new Date();
    if (!auction || auction.scheduledEndAt <= now) throw new LiveAuctionError("This auction is no longer open for live controls.");

    let action: string;
    let newValue: Prisma.InputJsonObject;
    let createdAt = now;
    if (command.type === "extend") {
      const ids = [...new Set(command.lotIds)];
      const lots = await tx.auctionItem.findMany({
        where: { id: { in: ids }, auctionId, status: "ACTIVE" },
        select: { id: true, biddingEndsAt: true },
      });
      if (lots.length !== ids.length || lots.some((lot) => effectiveLotDeadline(lot.biddingEndsAt, auction.scheduledEndAt) <= now)) {
        throw new LiveAuctionError("One or more selected lots are closed or unavailable. Refresh and select open lots.");
      }
      const result = await extendLotDeadlines(tx, auctionId, auction.scheduledEndAt, lots, command.minutes, now >= auction.scheduledStartAt);
      action = "LIVE_LOTS_EXTENDED";
      newValue = { reason, minutes: command.minutes, lots: result.changes, endsAt: result.auctionEndsAt.toISOString() };
    } else {
      action = command.type === "notice" ? noticeActions[0] : noticeActions[1];
      newValue = command.type === "notice" ? { message } : {};
      const previous = await tx.auditLog.findFirst({
        where: { entityType: "AUCTION", entityId: auctionId, action: { in: [...noticeActions] } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { createdAt: true },
      });
      if (previous && previous.createdAt >= now) createdAt = new Date(previous.createdAt.getTime() + 1);
    }
    await tx.auditLog.create({ data: { id: eventId, actorUserId: actor.id, action, entityType: "AUCTION", entityId: auctionId, newValue, createdAt } });
  });
}
