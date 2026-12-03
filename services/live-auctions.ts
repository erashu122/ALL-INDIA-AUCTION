import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";

import { roleHasPermission } from "../lib/permissions.ts";
import { prisma } from "../lib/prisma.ts";
import type { AuthenticatedUser } from "../types/auth.ts";
import { effectiveLotDeadline, extendLotDeadlines, liveAuctionStatuses, liveNotice, lockAuction, noticeActions } from "./auction-live-state.ts";
import { acceptedBidStatuses, assignedLotFilter } from "./event-bid-permissions.ts";
import { chooseProxyBid } from "./proxy-bid-pricing.ts";

export class LiveAuctionError extends Error {}

const liveStatuses = liveAuctionStatuses;
const roomStatuses = [...liveStatuses, "CLOSED", "RESULT_DECLARED", "COMPLETED"] as const;
const priceTypes = ["FORWARD", "REVERSE"] as const;
const validBids: Prisma.BidWhereInput = { status: { in: [...acceptedBidStatuses] }, amount: { not: null } };
const approvedParticipation = { status: "APPROVED", eligibilityStatus: "ELIGIBLE" } as const;

async function vendorId(actor: AuthenticatedUser) {
  if (actor.role !== "VENDOR" || actor.mustChangePassword || !roleHasPermission(actor.role, "BIDS:BID")) {
    throw new LiveAuctionError("Sign in as an eligible vendor to bid.");
  }
  const membership = await prisma.userOrganization.findFirst({
    where: { userId: actor.id, isPrimary: true, organization: { type: "VENDOR", isActive: true } },
    select: { organizationId: true },
  });
  if (!membership) throw new LiveAuctionError("Your active vendor organization is unavailable.");
  return membership.organizationId;
}

function eligibleForAuction(vendorOrganizationId: string): Prisma.AuctionWhereInput {
  return {
    participations: { some: { vendorOrganizationId, ...approvedParticipation } },
    AND: [
      { OR: [{ emdRequired: false }, { emdRecords: { some: { vendorOrganizationId, status: "VERIFIED" } } }] },
      { OR: [
        { vendorDocumentRequired: false },
        { participations: { some: { vendorOrganizationId, verificationDocument: { is: { verifiedAt: { not: null } } } } } },
      ] },
    ],
  };
}

function participationWithLotAccess(lotId: string): Prisma.VendorParticipationWhereInput {
  return {
    ...approvedParticipation,
    OR: [
      { lotBidPermissions: { some: { auctionItemId: lotId, allowed: true } } },
      { allLotsAllowed: true, lotBidPermissions: { none: { auctionItemId: lotId, allowed: false } } },
    ],
  };
}

function bidOrder(type: "FORWARD" | "REVERSE"): Prisma.BidOrderByWithRelationInput[] {
  return [{ amount: type === "FORWARD" ? "desc" : "asc" }, { sequenceNumber: "asc" }];
}

type BidRoomLotStanding = {
  lotId: string;
  bidCount: number;
  leadingBid: Prisma.Decimal;
  myLastBid: Prisma.Decimal | null;
  myRank: number | null;
};

async function getBidRoomStandings(auctionId: string, lotIds: string[], organizationId: string, type: "FORWARD" | "REVERSE") {
  const direction = type === "FORWARD" ? Prisma.sql`DESC` : Prisma.sql`ASC`;
  const standings = await prisma.$queryRaw<BidRoomLotStanding[]>`
    WITH bids AS (
      SELECT "auctionItemId" AS "lotId", "vendorOrganizationId", amount, "sequenceNumber",
        row_number() OVER (PARTITION BY "auctionItemId", "vendorOrganizationId"
          ORDER BY amount ${direction}, "sequenceNumber") AS best,
        row_number() OVER (PARTITION BY "auctionItemId", "vendorOrganizationId"
          ORDER BY "sequenceNumber" DESC) AS latest
      FROM "Bid"
      WHERE "auctionId" = ${auctionId} AND "auctionItemId" IN (${Prisma.join(lotIds)})
        AND status IN ('SUBMITTED', 'ACCEPTED') AND amount IS NOT NULL
    ), standings AS (
      SELECT "lotId", "vendorOrganizationId", amount,
        row_number() OVER (PARTITION BY "lotId" ORDER BY amount ${direction}, "sequenceNumber")::int AS rank
      FROM bids WHERE best = 1
    ), totals AS (
      SELECT "lotId", count(*)::int AS "bidCount",
        max(amount) FILTER (WHERE "vendorOrganizationId" = ${organizationId} AND latest = 1) AS "myLastBid"
      FROM bids GROUP BY "lotId"
    )
    SELECT totals.*, leader.amount AS "leadingBid", mine.rank AS "myRank"
    FROM totals
    JOIN standings AS leader ON leader."lotId" = totals."lotId" AND leader.rank = 1
    LEFT JOIN standings AS mine ON mine."lotId" = totals."lotId" AND mine."vendorOrganizationId" = ${organizationId}
  `;
  return new Map(standings.map((standing) => [standing.lotId, standing]));
}

export async function listVendorLiveAuctions(actor: AuthenticatedUser) {
  const organizationId = await vendorId(actor);
  return prisma.auction.findMany({
    where: vendorLiveAuctionFilter(organizationId, new Date()),
    select: { id: true, auctionNumber: true, title: true, type: true, scheduledEndAt: true, timezone: true },
    orderBy: { scheduledEndAt: "asc" },
    take: 100,
  });
}

export function vendorLiveAuctionFilter(organizationId: string, now: Date): Prisma.AuctionWhereInput {
  return {
    ...eligibleForAuction(organizationId),
    items: { some: { AND: [assignedLotFilter(organizationId), { OR: [{ biddingEndsAt: null }, { biddingEndsAt: { gt: now } }] }] } },
    status: { in: [...liveStatuses] },
    type: { in: [...priceTypes] },
    scheduledStartAt: { lte: now },
    scheduledEndAt: { gt: now },
  };
}

export async function getVendorBidRoom(actor: AuthenticatedUser, auctionId: string) {
  const organizationId = await vendorId(actor);
  const accessibleLots = assignedLotFilter(organizationId);
  const header = await prisma.auction.findFirst({
    where: { id: auctionId, ...eligibleForAuction(organizationId), status: { in: [...roomStatuses] }, items: { some: accessibleLots } },
    select: { type: true },
  });
  if (!header || header.type === "RANK") return null;
  const type = header.type;

  const auction = await prisma.auction.findFirst({
    where: { id: auctionId, ...eligibleForAuction(organizationId), status: { in: [...roomStatuses] }, type: header.type },
    select: {
      id: true, auctionNumber: true, title: true, type: true, status: true, currency: true, timezone: true,
      scheduledStartAt: true, scheduledEndAt: true, bidStepAmount: true, startingPrice: true, minimumBidValue: true, maximumBidValue: true,
      autoExtensionEnabled: true, extensionDurationMinutes: true, extensionTriggerMinutes: true, maximumExtensions: true,
      items: {
        where: accessibleLots,
        orderBy: { lotNumber: "asc" },
        select: {
          id: true, lotNumber: true, name: true, quantity: true, unit: true, startingPrice: true, bidStepAmount: true, biddingEndsAt: true,
          proxyBidLimits: { where: { vendorOrganizationId: organizationId }, select: { amount: true } },
        },
      },
    },
  });
  if (!auction || !auction.items.length) return null;

  const [notice, standings] = await Promise.all([
    prisma.auditLog.findFirst({
      where: { entityId: auctionId, entityType: "AUCTION", action: { in: [...noticeActions] } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { id: true, action: true, createdAt: true, newValue: true },
    }),
    getBidRoomStandings(auctionId, auction.items.map(({ id }) => id), organizationId, type),
  ]);
  const now = Date.now();
  const {
    scheduledStartAt, scheduledEndAt, items, bidStepAmount, startingPrice, minimumBidValue, maximumBidValue,
    autoExtensionEnabled, extensionDurationMinutes, extensionTriggerMinutes, maximumExtensions, ...details
  } = auction;
  const extensionWindow = extensionTriggerMinutes ?? extensionDurationMinutes;
  return {
    ...details,
    startsAt: scheduledStartAt.toISOString(),
    endsAt: scheduledEndAt.toISOString(),
    serverTime: now,
    notice: liveNotice(notice ?? undefined),
    autoExtension: autoExtensionEnabled && extensionDurationMinutes && extensionWindow && maximumExtensions !== 0
      ? { windowMinutes: extensionWindow, addMinutes: extensionDurationMinutes, maximumExtensions } : null,
    biddingOpen: liveStatuses.some((status) => status === auction.status)
      && now >= scheduledStartAt.getTime() && now < scheduledEndAt.getTime(),
    lots: items.map(({ proxyBidLimits, bidStepAmount: itemStep, startingPrice: itemPrice, biddingEndsAt, quantity, ...item }) => {
      const step = itemStep ?? bidStepAmount;
      const openingPrice = itemPrice ?? startingPrice;
      const standing = standings.get(item.id);
      const leader = standing?.leadingBid;
      const nextBid = nextBidAmount(type, leader, step, openingPrice);
      const leading = standing?.myRank === 1;
      const bidToWin = leading ? null : bidToWinAmount(type, leader, step, openingPrice, { minimumBidValue, maximumBidValue });
      return {
        ...item,
        quantity: quantity.toString(),
        endsAt: effectiveLotDeadline(biddingEndsAt, scheduledEndAt).toISOString(),
        bidCount: standing?.bidCount ?? 0,
        leadingBid: leader?.toFixed(2) ?? null,
        leading,
        myLastBid: standing?.myLastBid?.toFixed(2) ?? null,
        myRank: standing?.myRank ?? null,
        startingPrice: openingPrice?.toFixed(2) ?? null,
        bidStep: step?.toFixed(2) ?? null,
        proxyLimit: proxyBidLimits.at(0)?.amount.toFixed(2) ?? null,
        nextBid: nextBid?.gt(0) && (!minimumBidValue || nextBid.gte(minimumBidValue))
          && (!maximumBidValue || nextBid.lte(maximumBidValue)) ? nextBid.toFixed(2) : null,
        bidToWin: bidToWin?.toFixed(2) ?? null,
      };
    }),
  };
}

export type VendorBidRoom = NonNullable<Awaited<ReturnType<typeof getVendorBidRoom>>>;

function nextBidAmount(
  type: "FORWARD" | "REVERSE",
  leader: Prisma.Decimal | null | undefined,
  step: Prisma.Decimal | null,
  openingPrice: Prisma.Decimal | null,
) {
  if (!leader) return openingPrice;
  if (!step || step.lte(0)) return null;
  return type === "FORWARD" ? leader.plus(step) : leader.minus(step);
}

function bidToWinAmount(
  type: "FORWARD" | "REVERSE",
  leader: Prisma.Decimal | undefined,
  step: Prisma.Decimal | null,
  openingPrice: Prisma.Decimal | null,
  range: { minimumBidValue: Prisma.Decimal | null; maximumBidValue: Prisma.Decimal | null },
) {
  // The shortcut moves one step from the leader, or from the starting price before the first bid.
  let quote = nextBidAmount(type, leader ?? openingPrice, step, null);
  if (!quote) return null;
  const { minimumBidValue, maximumBidValue } = range;
  if (!leader && type === "FORWARD" && minimumBidValue) quote = Prisma.Decimal.max(quote, minimumBidValue);
  if (!leader && type === "REVERSE" && maximumBidValue) quote = Prisma.Decimal.min(quote, maximumBidValue);
  return quote.gt(0) && (!minimumBidValue || quote.gte(minimumBidValue))
    && (!maximumBidValue || quote.lte(maximumBidValue)) ? quote : null;
}

function parseBidAmount(value: string) {
  if (!/^\d{1,16}(?:\.\d{1,2})?$/.test(value.trim())) {
    throw new LiveAuctionError("Enter a positive bid amount with at most two decimal places.");
  }
  const amount = new Prisma.Decimal(value.trim());
  if (amount.lte(0)) throw new LiveAuctionError("Enter a positive bid amount.");
  return amount;
}

async function openBidContext(tx: Prisma.TransactionClient, organizationId: string, auctionId: string, lotId: string) {
  await lockAuction(tx, auctionId);
  const auction = await tx.auction.findFirst({
    where: { id: auctionId, ...eligibleForAuction(organizationId), status: { in: [...liveStatuses] } },
    include: { items: { where: { id: lotId, ...assignedLotFilter(organizationId) } } },
  });
  const now = new Date();
  if (!auction || now < auction.scheduledStartAt || now >= auction.scheduledEndAt) {
    throw new LiveAuctionError("Bidding is closed or your participation is ineligible.");
  }
  if (auction.type === "RANK") throw new LiveAuctionError("This bid room supports forward and reverse auctions.");
  const lot = auction.items[0];
  if (!lot) throw new LiveAuctionError("This lot is unavailable or you do not have permission to bid on it.");
  const lotDeadline = effectiveLotDeadline(lot.biddingEndsAt, auction.scheduledEndAt);
  if (now >= lotDeadline) throw new LiveAuctionError("Bidding for this lot has closed.");

  const step = lot.bidStepAmount ?? auction.bidStepAmount;
  if (!step || step.lte(0)) throw new LiveAuctionError("This lot has no valid bid step. Contact the auction team.");
  const leader = await tx.bid.findFirst({
    where: { ...validBids, auctionId, auctionItemId: lotId },
    orderBy: bidOrder(auction.type),
    select: { amount: true, vendorOrganizationId: true },
  });
  return { auction, type: auction.type, lot, lotDeadline, now, step,
    opening: lot.startingPrice ?? auction.startingPrice,
    leader: leader?.amount ? { amount: leader.amount, vendorOrganizationId: leader.vendorOrganizationId } : null };
}

type BidContext = Awaited<ReturnType<typeof openBidContext>>;

function assertBidRange(context: BidContext, amount: Prisma.Decimal) {
  const { minimumBidValue, maximumBidValue } = context.auction;
  if ((minimumBidValue && amount.lt(minimumBidValue)) || (maximumBidValue && amount.gt(maximumBidValue))) {
    throw new LiveAuctionError("The bid is outside the permitted auction price range.");
  }
}

async function recordLiveBid(
  tx: Prisma.TransactionClient, context: BidContext,
  bid: { vendorOrganizationId: string; actorUserId: string | null; amount: Prisma.Decimal; isProxy: boolean },
) {
  const { auction, lot, now } = context;
  const sequence = await tx.bid.aggregate({ where: { auctionId: auction.id }, _max: { sequenceNumber: true } });
  const saved = await tx.bid.create({
    data: {
      auctionId: auction.id, auctionItemId: lot.id, vendorOrganizationId: bid.vendorOrganizationId,
      amount: bid.amount, isProxy: bid.isProxy, sequenceNumber: (sequence._max.sequenceNumber ?? 0) + 1,
      bidReference: randomUUID(), status: "ACCEPTED", submittedAt: now,
    },
    select: { id: true, bidReference: true },
  });
  await tx.auditLog.create({
    data: {
      actorUserId: bid.actorUserId, action: bid.isProxy ? "PROXY_BID_ACCEPTED" : "LIVE_BID_ACCEPTED", entityType: "BID", entityId: saved.id,
      newValue: { auctionId: auction.id, lotId: lot.id, amount: bid.amount.toFixed(2) },
    },
  });
  return saved;
}

async function respondWithProxy(tx: Prisma.TransactionClient, context: BidContext, standing: BidContext["leader"]) {
  const { auction, lot, type, step } = context;
  const limits = await tx.proxyBidLimit.findMany({
    where: {
      auctionItemId: lot.id,
      vendorOrganization: {
        isActive: true,
        vendorParticipations: { some: {
          auctionId: auction.id,
          ...participationWithLotAccess(lot.id),
          ...(auction.vendorDocumentRequired ? { verificationDocument: { is: { verifiedAt: { not: null } } } } : {}),
        } },
        emdRecords: auction.emdRequired ? { some: { auctionId: auction.id, status: "VERIFIED" } } : undefined,
      },
    },
    orderBy: [{ createdAt: "asc" }, { vendorOrganizationId: "asc" }],
    select: { vendorOrganizationId: true, amount: true, configuredById: true },
  });
  let opening = context.opening;
  if (opening && type === "FORWARD" && auction.minimumBidValue) opening = Prisma.Decimal.max(opening, auction.minimumBidValue);
  if (opening && type === "REVERSE" && auction.maximumBidValue) opening = Prisma.Decimal.min(opening, auction.maximumBidValue);
  const response = chooseProxyBid(type, step, opening, standing, limits);
  if (!response) return null;
  return recordLiveBid(tx, context, {
    amount: response.amount, vendorOrganizationId: response.vendorOrganizationId, actorUserId: response.configuredById, isProxy: true,
  });
}

async function updateBidClock(tx: Prisma.TransactionClient, context: BidContext, actorUserId: string) {
  const { auction, lot, lotDeadline, now } = context;
  const minutes = auction.extensionDurationMinutes ?? 0;
  const trigger = auction.extensionTriggerMinutes ?? minutes;
  const extensionWindow = auction.autoExtensionEnabled && minutes > 0 && trigger > 0
    && lotDeadline.getTime() - now.getTime() <= trigger * 60_000;
  if (extensionWindow) {
    const extensions = auction.maximumExtensions === null ? 0 : await tx.auditLog.count({
      where: { entityType: "AUCTION", entityId: auction.id, action: "LIVE_AUCTION_EXTENDED" },
    });
    if (auction.maximumExtensions === null || extensions < auction.maximumExtensions) {
      const result = await extendLotDeadlines(tx, auction.id, auction.scheduledEndAt, [lot], minutes);
      await tx.auditLog.create({
        data: {
          actorUserId, action: "LIVE_AUCTION_EXTENDED", entityType: "AUCTION", entityId: auction.id,
          newValue: { endsAt: result.auctionEndsAt.toISOString(), lots: result.changes },
        },
      });
      return;
    }
  }
  if (auction.status === "PUBLISHED" || auction.status === "UPCOMING") {
    await tx.auction.update({ where: { id: auction.id }, data: { status: "LIVE" } });
  }
}

export async function placeLiveBid(actor: AuthenticatedUser, auctionId: string, lotId: string, value: string, mode: "manual" | "bid-to-win" = "manual") {
  const organizationId = await vendorId(actor);
  const amount = parseBidAmount(value);
  return prisma.$transaction(async (tx) => {
    const context = await openBidContext(tx, organizationId, auctionId, lotId);
    if (mode === "bid-to-win") {
      if (context.leader?.vendorOrganizationId === organizationId) throw new LiveAuctionError("You are already leading this lot.");
      const current = bidToWinAmount(context.type, context.leader?.amount, context.step, context.opening, context.auction);
      if (!current) throw new LiveAuctionError("Bid to Win is unavailable at the current lot price.");
      if (!amount.eq(current)) throw new LiveAuctionError("The price changed. Review the new Bid to Win amount before bidding again.");
    }
    assertBidRange(context, amount);
    const target = nextBidAmount(context.type, context.leader?.amount, context.step, context.opening);
    if (target && (context.type === "FORWARD" ? amount.lt(target) : amount.gt(target))) {
      const direction = context.type === "FORWARD" ? "at least" : "at most";
      throw new LiveAuctionError(`Enter ${direction} ${context.auction.currency} ${target.toFixed(2)}.`);
    }
    const bid = await recordLiveBid(tx, context, { vendorOrganizationId: organizationId, actorUserId: actor.id, amount, isProxy: false });
    await respondWithProxy(tx, context, { vendorOrganizationId: organizationId, amount });
    await updateBidClock(tx, context, actor.id);
    return { ...bid, amount: amount.toFixed(2) };
  });
}

export async function saveProxyBidLimit(actor: AuthenticatedUser, auctionId: string, lotId: string, value: string | null) {
  const organizationId = await vendorId(actor);
  const amount = value === null ? null : parseBidAmount(value);
  return prisma.$transaction(async (tx) => {
    const context = await openBidContext(tx, organizationId, auctionId, lotId);
    const key = { auctionItemId: lotId, vendorOrganizationId: organizationId };
    if (!amount) {
      await tx.proxyBidLimit.deleteMany({ where: key });
      return;
    }
    assertBidRange(context, amount);
    await tx.proxyBidLimit.upsert({
      where: { auctionItemId_vendorOrganizationId: key },
      create: { ...key, amount, configuredById: actor.id, createdAt: context.now },
      update: { amount, configuredById: actor.id },
    });
    const bid = await respondWithProxy(tx, context, context.leader);
    if (bid) await updateBidClock(tx, context, actor.id);
  });
}

export async function declareLiveAuctionResults(actor: AuthenticatedUser, auctionId: string) {
  if ((actor.role !== "ADMIN" && actor.role !== "SUPER_ADMIN") || actor.mustChangePassword
    || !roleHasPermission(actor.role, "AUCTIONS:APPROVE")) {
    throw new LiveAuctionError("You are not allowed to declare results.");
  }
  await prisma.$transaction(async (tx) => {
    await lockAuction(tx, auctionId);
    const auction = await tx.auction.findFirst({
      where: { id: auctionId, status: { in: [...liveStatuses, "CLOSED"] }, scheduledEndAt: { lte: new Date() } },
      select: { type: true, items: { where: { status: "ACTIVE" }, select: { id: true } } },
    });
    if (!auction || auction.type === "RANK") throw new LiveAuctionError("Results can be declared after a forward or reverse auction ends.");
    const orderBy = bidOrder(auction.type);
    const declaredAt = new Date();
    for (const lot of auction.items) {
      const winner = await tx.bid.findFirst({
        where: { ...validBids, auctionId, auctionItemId: lot.id },
        orderBy,
        select: { id: true, vendorOrganizationId: true },
      });
      await tx.auctionResult.create({
        data: {
          auctionId, auctionItemId: lot.id, status: "DECLARED", declaredAt, declaredById: actor.id,
          winningBidId: winner?.id, winningVendorId: winner?.vendorOrganizationId,
        },
      });
    }
    await tx.auction.update({ where: { id: auctionId }, data: { status: "RESULT_DECLARED", updatedById: actor.id } });
    await tx.auditLog.create({
      data: {
        actorUserId: actor.id, action: "LIVE_AUCTION_RESULTS_DECLARED", entityType: "AUCTION", entityId: auctionId,
        newValue: { lotCount: auction.items.length },
      },
    });
  });
}

export async function listVendorBidHistory(actor: AuthenticatedUser) {
  const organizationId = await vendorId(actor);
  return prisma.bid.findMany({
    where: { vendorOrganizationId: organizationId },
    orderBy: [{ submittedAt: "desc" }, { sequenceNumber: "desc" }],
    take: 100,
    select: {
      id: true, bidReference: true, amount: true, submittedAt: true, status: true,
      isProxy: true,
      auction: { select: { id: true, title: true, currency: true, timezone: true } },
      auctionItem: { select: { lotNumber: true, name: true } },
    },
  });
}

export async function listVendorWonLots(actor: AuthenticatedUser) {
  const organizationId = await vendorId(actor);
  return prisma.auctionResult.findMany({
    where: { winningVendorId: organizationId, status: { in: ["DECLARED", "APPROVED"] } },
    orderBy: { declaredAt: "desc" },
    take: 100,
    select: {
      id: true, declaredAt: true,
      auction: { select: { title: true, currency: true, timezone: true } },
      auctionItem: { select: { lotNumber: true, name: true } },
      winningBid: { select: { amount: true } },
    },
  });
}
