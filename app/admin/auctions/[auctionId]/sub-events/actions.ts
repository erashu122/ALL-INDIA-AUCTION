"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getAuthenticatedUser } from "@/lib/auth";
import { AuctionDraftError, changeDraftSubEvent } from "@/services/auction-drafts";

export type SubEventActionState = { error?: string };

export async function saveSubEventAction(
  auctionId: string, lotId: string | undefined, updatedAt: string, _previous: SubEventActionState, formData: FormData,
): Promise<SubEventActionState> {
  const actor = await getAuthenticatedUser();
  if (!actor) return { error: "Sign in again to edit sub-events." };
  const item = formData.get("operation") === "remove" ? undefined : Object.fromEntries(
    ["lotNumber", "name", "quantity", "unit", "startingPrice", "bidStepAmount", "description", "gstApplicable", "gstRate"].map((key) => [key, String(formData.get(key) ?? "")]),
  );
  try {
    await changeDraftSubEvent(actor, auctionId, { updatedAt, lotId, item });
  } catch (error) {
    if (error instanceof AuctionDraftError) return { error: error.message };
    console.error("Could not save sub-event", error);
    return { error: "Sub-event could not be saved. Refresh the event and try again." };
  }
  revalidatePath(`/admin/auctions/${auctionId}`);
  revalidatePath(`/admin/auctions/${auctionId}/sub-events`);
  redirect(`/admin/auctions/${auctionId}/sub-events`);
}
