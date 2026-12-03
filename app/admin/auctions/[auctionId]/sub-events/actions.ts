"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getAuthenticatedUser } from "@/lib/auth";
import { AuctionDraftError, changeDraftSubEvent, importDraftSubEvents } from "@/services/auction-drafts";
import { parseSubEventCsv } from "@/services/sub-event-csv";

export type SubEventActionState = { error?: string };
export type SubEventImportState = { error?: string; count?: number };

export async function importSubEventsAction(auctionId: string, updatedAt: string, _previous: SubEventImportState, formData: FormData): Promise<SubEventImportState> {
  const actor = await getAuthenticatedUser();
  if (!actor) return { error: "Sign in again to import sub-events." };
  const csv = formData.get("file");
  if (!(csv instanceof File) || !csv.name.toLowerCase().endsWith(".csv") || !csv.size || csv.size > 512 * 1024) {
    return { error: "Choose a non-empty CSV file up to 512 KB." };
  }
  try {
    let text: string;
    try { text = new TextDecoder("utf-8", { fatal: true }).decode(await csv.arrayBuffer()); }
    catch { return { error: "Save the spreadsheet as CSV UTF-8, then upload it again." }; }
    const count = await importDraftSubEvents(actor, auctionId, updatedAt, parseSubEventCsv(text));
    revalidatePath(`/admin/auctions/${auctionId}`, "layout");
    revalidatePath("/admin/auctions");
    return { count };
  } catch (error) {
    if (error instanceof AuctionDraftError) return { error: error.message };
    console.error("Could not import sub-events", error);
    return { error: "Could not import lots. Refresh the event and check the list before retrying." };
  }
}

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
