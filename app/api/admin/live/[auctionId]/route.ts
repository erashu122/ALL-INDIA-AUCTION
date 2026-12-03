import { getAuthenticatedUser } from "@/lib/auth";
import { updateAdminLiveAuction, type LiveControlCommand } from "@/services/admin-live-auctions";
import { LiveAuctionError } from "@/services/live-auctions";

export async function POST(request: Request, { params }: { params: Promise<{ auctionId: string }> }) {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json"
    || request.headers.get("sec-fetch-site") === "cross-site") {
    return Response.json({ error: "Send live updates from the admin workspace." }, { status: 415 });
  }
  const actor = await getAuthenticatedUser();
  if (!actor) return Response.json({ error: "Sign in to update the auction." }, { status: 401 });
  const data = await request.json().catch(() => null);
  if (typeof data?.requestId !== "string" || !/^[\da-f-]{36}$/i.test(data.requestId)) {
    return Response.json({ error: "Refresh the page and submit the update again." }, { status: 400 });
  }
  let command: LiveControlCommand;
  if (data?.type === "extend" && typeof data.minutes === "number" && typeof data.reason === "string"
    && Array.isArray(data.lotIds) && data.lotIds.every((id: unknown) => typeof id === "string")) {
    command = { type: "extend", lotIds: data.lotIds, minutes: data.minutes, reason: data.reason };
  } else if (data?.type === "extend-to" && typeof data.closesAt === "string" && typeof data.reason === "string"
    && Array.isArray(data.lotIds) && data.lotIds.every((id: unknown) => typeof id === "string")) {
    command = { type: "extend-to", lotIds: data.lotIds, closesAt: data.closesAt, reason: data.reason };
  } else if (data?.type === "notice" && typeof data.message === "string") {
    command = { type: "notice", message: data.message };
  } else if (data?.type === "clear-notice") {
    command = { type: "clear-notice" };
  } else {
    return Response.json({ error: "Enter a valid auction update." }, { status: 400 });
  }

  const { auctionId } = await params;
  try {
    await updateAdminLiveAuction(actor, auctionId, command, data.requestId);
    return Response.json({ saved: true });
  } catch (error) {
    if (error instanceof LiveAuctionError) return Response.json({ error: error.message }, { status: 422 });
    console.error("Live auction control failed", error);
    return Response.json({ error: "Could not confirm the update. Check the activity log before retrying." }, { status: 500 });
  }
}
