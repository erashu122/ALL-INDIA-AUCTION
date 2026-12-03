import type { Prisma } from "@prisma/client";

export const liveAuctionStatuses = ["PUBLISHED", "UPCOMING", "LIVE", "EXTENDED"] as const;

export async function lockAuction(tx: Prisma.TransactionClient, auctionId: string) {
  await tx.$queryRaw`SELECT id FROM "Auction" WHERE id = ${auctionId} FOR UPDATE`;
}

export function effectiveLotDeadline(lotDeadline: Date | null, auctionDeadline: Date) {
  return lotDeadline && lotDeadline < auctionDeadline ? lotDeadline : auctionDeadline;
}

export async function extendLotDeadlines(
  tx: Prisma.TransactionClient,
  auctionId: string,
  auctionDeadline: Date,
  lots: readonly { id: string; biddingEndsAt: Date | null }[],
  extension: number | Date,
  markExtended = true,
) {
  // Preserve every unselected lot's deadline before moving the auction's overall close.
  await tx.auctionItem.updateMany({
    where: { auctionId, status: "ACTIVE", biddingEndsAt: null },
    data: { biddingEndsAt: auctionDeadline },
  });
  let auctionEndsAt = auctionDeadline;
  const changes: { lotId: string; endsAt: string }[] = [];
  const batches = new Map<number, string[]>();
  for (const lot of lots) {
    const deadline = effectiveLotDeadline(lot.biddingEndsAt, auctionDeadline);
    const endsAt = typeof extension === "number" ? new Date(deadline.getTime() + extension * 60_000) : extension;
    const batch = batches.get(endsAt.getTime()) ?? [];
    batch.push(lot.id);
    batches.set(endsAt.getTime(), batch);
    if (endsAt > auctionEndsAt) auctionEndsAt = endsAt;
    changes.push({ lotId: lot.id, endsAt: endsAt.toISOString() });
  }
  for (const [endsAt, ids] of batches) {
    await tx.auctionItem.updateMany({ where: { auctionId, id: { in: ids } }, data: { biddingEndsAt: new Date(endsAt) } });
  }
  await tx.auction.update({
    where: { id: auctionId }, data: { scheduledEndAt: auctionEndsAt, status: markExtended ? "EXTENDED" : undefined },
  });
  return { auctionEndsAt, changes };
}

export const noticeActions = ["LIVE_NOTICE_POSTED", "LIVE_NOTICE_CLEARED"] as const;

export function liveNotice(event: { id: string; action: string; createdAt: Date; newValue: Prisma.JsonValue | null } | undefined) {
  const value = event?.newValue;
  if (!event || event.action !== noticeActions[0] || !value || typeof value !== "object"
    || !("message" in value) || typeof value.message !== "string") return null;

  return { id: event.id, message: value.message, postedAt: event.createdAt.toISOString() };
}
