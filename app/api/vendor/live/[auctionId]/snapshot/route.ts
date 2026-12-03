import { createHash } from "node:crypto";

import { getAuthenticatedUser } from "@/lib/auth";
import { getVendorBidRoom, LiveAuctionError } from "@/services/live-auctions";

export async function GET(request: Request, { params }: { params: Promise<{ auctionId: string }> }) {
  const actor = await getAuthenticatedUser();
  if (!actor) return new Response(null, { status: 401 });
  const { auctionId } = await params;
  const room = await getVendorBidRoom(actor, auctionId).catch((error: unknown) => {
    if (error instanceof LiveAuctionError) return null;
    throw error;
  });
  if (!room) return new Response(null, { status: 404 });

  const { serverTime, ...snapshot } = room;
  const body = JSON.stringify(snapshot);
  const version = '"' + createHash("sha256").update(body).digest("base64url") + '"';
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "private, no-store",
    ETag: version,
    "X-Auction-Time": String(serverTime),
  };
  return request.headers.get("if-none-match") === version
    ? new Response(null, { status: 304, headers })
    : new Response(body, { headers });
}
