import { roleHasPermission } from "../lib/permissions.ts";
import { prisma } from "../lib/prisma.ts";
import type { AuthenticatedUser } from "../types/auth.ts";
import { AuctionReviewError, validateAuctionCompleteness } from "./auction-review.ts";
import { lockAuction } from "./auction-live-state.ts";

export async function publishAuction(actor: AuthenticatedUser, auctionId: string) {
  if ((actor.role !== "ADMIN" && actor.role !== "SUPER_ADMIN") || actor.mustChangePassword || !roleHasPermission(actor.role, "AUCTIONS:APPROVE")) throw new AuctionReviewError("You are not allowed to publish auctions.");
  const auction = await validateAuctionCompleteness(auctionId);
  await prisma.$transaction(async (tx) => {
    await lockAuction(tx, auctionId);
    if (auction.status !== "APPROVED") throw new AuctionReviewError("Approve this event before publishing it.");
    if (auction.type !== "RANK" && auction.participationType === "RESTRICTED") {
      const [lotCount, participants] = await Promise.all([
        tx.auctionItem.count({ where: { auctionId, status: "ACTIVE" } }),
        tx.vendorParticipation.findMany({
          where: { auctionId, status: "APPROVED", vendorOrganization: { isActive: true } },
          select: {
            allLotsAllowed: true,
            lotBidPermissions: { where: { auctionItem: { auctionId, status: "ACTIVE" } }, select: { allowed: true } },
          },
        }),
      ]);
      if (!participants.some(({ allLotsAllowed, lotBidPermissions }) => allLotsAllowed
        ? lotCount > lotBidPermissions.filter(({ allowed }) => !allowed).length
        : lotBidPermissions.some(({ allowed }) => allowed))) {
        throw new AuctionReviewError("Grant at least one vendor access to a lot in Bid permissions before publishing this restricted event.");
      }
    }
    const updated = await tx.auction.updateMany({ where: { id: auctionId, status: "APPROVED", updatedAt: auction.updatedAt }, data: { status: "PUBLISHED", updatedById: actor.id } });
    if (updated.count !== 1) throw new AuctionReviewError("This auction has already changed state. Refresh the page and try again.");
    await tx.auditLog.create({ data: { actorUserId: actor.id, action: "AUCTION_PUBLISHED", entityType: "AUCTION", entityId: auctionId, newValue: { from: "APPROVED", to: "PUBLISHED", auctionNumber: auction.auctionNumber } } });
  });
}

type PublicQuery = { query?: string; type?: "FORWARD" | "REVERSE" | "RANK" };

export async function getPublicAuctions({ query, type }: PublicQuery = {}) {
  const search = query?.trim();
  return prisma.auction.findMany({
    where: { status: "PUBLISHED", visibility: "PUBLIC", ...(type ? { type } : {}), ...(search ? { OR: [{ auctionNumber: { contains: search, mode: "insensitive" } }, { title: { contains: search, mode: "insensitive" } }] } : {}) },
    orderBy: { scheduledStartAt: "asc" }, take: 50,
    select: { id: true, auctionNumber: true, title: true, type: true, status: true, scheduledStartAt: true, scheduledEndAt: true, timezone: true, currency: true, bidStepAmount: true },
  });
}

export async function getPublicAuction(auctionId: string) {
  return prisma.auction.findFirst({
    where: { id: auctionId, status: "PUBLISHED", visibility: "PUBLIC" },
    select: { id: true, auctionNumber: true, title: true, description: true, type: true, status: true, scheduledStartAt: true, scheduledEndAt: true, timezone: true, currency: true, bidDirection: true, bidStepAmount: true, minimumBidValue: true, maximumBidValue: true, participationType: true, items: { where: { status: "ACTIVE" }, orderBy: { lotNumber: "asc" }, select: { id: true, lotNumber: true, name: true, description: true, quantity: true, unit: true, startingPrice: true, currency: true } }, documents: { where: { access: "PUBLIC" }, select: { id: true, name: true, fileName: true, mimeType: true } }, media: { where: { access: "PUBLIC" }, select: { id: true, type: true, fileName: true, mimeType: true } } },
  });
}
