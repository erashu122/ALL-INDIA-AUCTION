import { getAuthenticatedUser } from "@/lib/auth";
import { LiveAuctionError, placeLiveBid, saveProxyBidLimit } from "@/services/live-auctions";

export async function POST(request: Request, { params }: { params: Promise<{ auctionId: string }> }) {
  const contentType = request.headers.get("content-type")?.split(";")[0].trim();
  if (contentType !== "application/json" || request.headers.get("sec-fetch-site") === "cross-site") {
    return Response.json({ error: "Send bids from the auction room." }, { status: 415 });
  }

  const user = await getAuthenticatedUser();
  if (!user) return Response.json({ error: "Sign in again to place a bid." }, { status: 401 });

  const data = await request.json().catch(() => null);
  if (typeof data?.lotId !== "string"
    || (data.mode !== undefined && data.mode !== "bid-to-win" && data.mode !== "proxy")
    || (typeof data.amount !== "string" && !(data.mode === "proxy" && data.amount === null))) {
    return Response.json({ error: "Enter a bid amount." }, { status: 400 });
  }

  const { auctionId } = await params;
  try {
    if (data.mode === "proxy") {
      await saveProxyBidLimit(user, auctionId, data.lotId, data.amount);
      return Response.json({ saved: true });
    }
    const bid = await placeLiveBid(user, auctionId, data.lotId, data.amount, data.mode ?? "manual");
    return Response.json({ reference: bid.bidReference, amount: bid.amount }, { status: 201 });
  } catch (error) {
    if (error instanceof LiveAuctionError) {
      return Response.json({ error: error.message }, { status: 422 });
    }
    console.error("Could not save live bid", error);
    return Response.json({ error: "The bid could not be confirmed. Check My Bids before retrying." }, { status: 500 });
  }
}
