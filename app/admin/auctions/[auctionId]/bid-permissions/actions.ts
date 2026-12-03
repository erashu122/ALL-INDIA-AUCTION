"use server";

import { revalidatePath } from "next/cache";

import { getAuthenticatedUser } from "@/lib/auth";
import { EventBidPermissionError, updateEventBidPermissions } from "@/services/event-bid-permissions";

export type BidPermissionActionState = { error?: string; success?: string };

export async function updateBidPermissionsAction(
  auctionId: string, _previous: BidPermissionActionState, formData: FormData,
): Promise<BidPermissionActionState> {
  const actor = await getAuthenticatedUser();
  if (!actor) return { error: "Sign in again to manage bid access." };
  const operation = formData.get("operation");
  const scope = formData.get("scope");
  if ((operation !== "grant" && operation !== "revoke") || (scope !== "event" && scope !== "lots")) {
    return { error: "Choose an action and which lots it applies to." };
  }

  try {
    const result = await updateEventBidPermissions(actor, auctionId, {
      operation,
      vendorIds: formData.getAll("vendorId").filter((value): value is string => typeof value === "string" && value.length <= 128),
      lotIds: scope === "event" ? null : formData.getAll("lotId").filter((value): value is string => typeof value === "string" && value.length <= 128),
      reason: String(formData.get("reason") ?? ""),
      withdrawBids: formData.get("withdrawBids") === "yes",
    });
    revalidatePath(`/admin/auctions/${auctionId}/bid-permissions`);
    revalidatePath(`/admin/live/${auctionId}`);
    revalidatePath("/vendor/live");
    const action = operation === "grant" ? "Access granted" : "Access withdrawn";
    return { success: `${action} for ${result.partyCount} ${result.partyCount === 1 ? "party" : "parties"}.`
      + (result.withdrawnBidCount ? ` ${result.withdrawnBidCount} existing bids withdrawn.` : "") };
  } catch (error) {
    if (error instanceof EventBidPermissionError) return { error: error.message };
    console.error("Could not update event bid permissions", error);
    return { error: "Bid access could not be updated. Refresh the event and try again." };
  }
}
