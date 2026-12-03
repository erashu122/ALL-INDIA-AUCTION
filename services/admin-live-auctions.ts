import type { Prisma } from "@prisma/client";

import { roleHasPermission } from "../lib/permissions.ts";
import { prisma } from "../lib/prisma.ts";
import { isAuctionTimeZone, parseAuctionLocalTime } from "../lib/auction-schedule.ts";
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
  | { type: "extend-to"; lotIds: string[]; closesAt: string; reason: string }
  | { type: "notice"; message: string }
  | { type: "clear-notice" };

const maxExtensionMinutes = 1440;

export async function updateAdminLiveAuction(actor: AuthenticatedUser, auctionId: string, command: LiveControlCommand, requestId?: string) {
  const extending = command.type === "extend" || command.type === "extend-to";
  assertAdmin(actor, extending ? "AUCTIONS:EXTEND" : "AUCTIONS:MANAGE");
  const reason = extending ? command.reason.trim() : "";
  const message = command.type === "notice" ? command.message.trim() : "";
  if (extending && (!command.lotIds.length || command.lotIds.length > 1_000 || !reason || reason.length > 300)) {
    throw new LiveAuctionError("Select up to 1,000 lots and provide a reason of up to 300 characters.");
  }
  if (command.type === "extend" && (!Number.isInteger(command.minutes) || command.minutes < 1 || command.minutes > maxExtensionMinutes)) {
    throw new LiveAuctionError("Enter an extension between 1 and 1,440 minutes.");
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
      select: { scheduledStartAt: true, scheduledEndAt: true, timezone: true },
    });
    const now = new Date();
    if (!auction || auction.scheduledEndAt <= now) throw new LiveAuctionError("This auction is no longer open for live controls.");

    let action: string;
    let newValue: Prisma.InputJsonObject;
    let createdAt = now;
    if (extending) {
      const ids = [...new Set(command.lotIds)];
      const lots = await tx.auctionItem.findMany({
        where: { id: { in: ids }, auctionId, status: "ACTIVE" },
        select: { id: true, biddingEndsAt: true },
      });
      if (lots.length !== ids.length || lots.some((lot) => effectiveLotDeadline(lot.biddingEndsAt, auction.scheduledEndAt) <= now)) {
        throw new LiveAuctionError("One or more selected lots are closed or unavailable. Refresh and select open lots.");
      }
      const extension = command.type === "extend" ? command.minutes : parseAuctionLocalTime(command.closesAt, auction.timezone);
      if (extension === undefined || (typeof extension !== "number" && lots.some((lot) => {
        const previous = effectiveLotDeadline(lot.biddingEndsAt, auction.scheduledEndAt);
        return extension <= previous || extension.getTime() - previous.getTime() > maxExtensionMinutes * 60_000;
      }))) throw new LiveAuctionError("Choose a valid close time after every selected lot's current deadline, by at most 24 hours.");

      const result = await extendLotDeadlines(tx, auctionId, auction.scheduledEndAt, lots, extension, now >= auction.scheduledStartAt);
      action = "LIVE_LOTS_EXTENDED";
      newValue = { reason, ...(typeof extension === "number" ? { minutes: extension } : { closesAt: extension.toISOString() }), lots: result.changes, endsAt: result.auctionEndsAt.toISOString() };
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

export async function updateEventSchedule(actor: AuthenticatedUser, auctionId: string, settings: {
  start: string; end: string; timezone: string; updatedAt: string; autoExtensionEnabled: boolean;
  triggerMinutes: number; durationMinutes: number; maximumExtensions: number | null; reason: string;
}) {
  assertAdmin(actor, "AUCTIONS:EXTEND");
  if (!isAuctionTimeZone(settings.timezone)) throw new LiveAuctionError("Use a valid time zone such as Asia/Kolkata or UTC.");
  const start = parseAuctionLocalTime(settings.start, settings.timezone);
  const end = parseAuctionLocalTime(settings.end, settings.timezone);
  const reason = settings.reason.trim();
  if (!start || !end || end <= start) throw new LiveAuctionError("Enter a valid start and a later end time in the selected time zone.");
  if (!reason || reason.length > 300) throw new LiveAuctionError("Enter a reason of up to 300 characters.");
  if (settings.autoExtensionEnabled && ([settings.triggerMinutes, settings.durationMinutes].some((value) => !Number.isInteger(value) || value < 1 || value > maxExtensionMinutes)
    || (settings.maximumExtensions !== null && (!Number.isInteger(settings.maximumExtensions) || settings.maximumExtensions < 1 || settings.maximumExtensions > 1000)))) {
    throw new LiveAuctionError("Use 1–1,440 minutes for the trigger and extension. The optional limit must be between 1 and 1,000.");
  }
  return prisma.$transaction(async (tx) => {
    await lockAuction(tx, auctionId);
    const event = await tx.auction.findUnique({ where: { id: auctionId }, select: {
      status: true, type: true, timezone: true, scheduledStartAt: true, scheduledEndAt: true, updatedAt: true,
      autoExtensionEnabled: true, extensionTriggerMinutes: true, extensionDurationMinutes: true, maximumExtensions: true,
      _count: { select: { bids: true } },
    } });
    const now = new Date();
    if (!event || event._count.bids || !["DRAFT", "APPROVED", "PUBLISHED", "UPCOMING"].includes(event.status)
      || (event.status !== "DRAFT" && event.scheduledStartAt <= now)) throw new LiveAuctionError("Update the event schedule before bidding opens. Use lot extensions during live bidding.");
    if (event.updatedAt.toISOString() !== settings.updatedAt) throw new LiveAuctionError("This event changed. Refresh and review its schedule before saving.");
    if (start <= now) throw new LiveAuctionError("Choose a start time in the future.");

    const changeMs = end.getTime() - event.scheduledEndAt.getTime();
    const firstLotClose = await tx.auctionItem.findFirst({
      where: { auctionId, biddingEndsAt: { not: null } }, orderBy: { biddingEndsAt: "asc" }, select: { biddingEndsAt: true },
    });
    if (firstLotClose?.biddingEndsAt && firstLotClose.biddingEndsAt.getTime() + changeMs <= start.getTime()) {
      throw new LiveAuctionError("This schedule would close a lot before the event opens. Choose a longer bidding window.");
    }
    if (changeMs) await tx.$executeRaw`UPDATE "AuctionItem" SET "biddingEndsAt" = "biddingEndsAt" + ${changeMs} * interval '1 millisecond', "updatedAt" = NOW() WHERE "auctionId" = ${auctionId} AND "biddingEndsAt" IS NOT NULL`;
    const options = {
      autoExtensionEnabled: settings.autoExtensionEnabled && event.type !== "RANK",
      extensionTriggerMinutes: settings.autoExtensionEnabled ? settings.triggerMinutes : null,
      extensionDurationMinutes: settings.autoExtensionEnabled ? settings.durationMinutes : null,
      maximumExtensions: settings.autoExtensionEnabled ? settings.maximumExtensions : null,
    };
    await tx.auction.update({ where: { id: auctionId }, data: { ...options, scheduledStartAt: start, scheduledEndAt: end, timezone: settings.timezone, updatedById: actor.id } });
    await tx.auditLog.create({ data: {
      actorUserId: actor.id, entityType: "AUCTION", entityId: auctionId, action: "EVENT_SCHEDULE_UPDATED",
      oldValue: { start: event.scheduledStartAt.toISOString(), end: event.scheduledEndAt.toISOString(), timezone: event.timezone,
        autoExtensionEnabled: event.autoExtensionEnabled, extensionTriggerMinutes: event.extensionTriggerMinutes,
        extensionDurationMinutes: event.extensionDurationMinutes, maximumExtensions: event.maximumExtensions },
      newValue: { start: start.toISOString(), end: end.toISOString(), timezone: settings.timezone, reason, ...options },
    } });
  });
}
