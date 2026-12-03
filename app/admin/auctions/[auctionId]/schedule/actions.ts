"use server";

import { revalidatePath } from "next/cache";

import { getAuthenticatedUser } from "@/lib/auth";
import { updateEventSchedule } from "@/services/admin-live-auctions";
import { LiveAuctionError } from "@/services/live-auctions";

export type ScheduleState = { error?: string; saved?: boolean };

export async function saveEventScheduleAction(auctionId: string, updatedAt: string, _previous: ScheduleState, data: FormData): Promise<ScheduleState> {
  const user = await getAuthenticatedUser();
  if (!user) return { error: "Sign in again to update the event." };
  const read = (name: string) => String(data.get(name) ?? "").trim();
  try {
    await updateEventSchedule(user, auctionId, {
      start: read("start"), end: read("end"), timezone: read("timezone"), updatedAt,
      autoExtensionEnabled: data.has("enabled"), triggerMinutes: Number(read("trigger")), durationMinutes: Number(read("duration")),
      maximumExtensions: read("limit") ? Number(read("limit")) : null, reason: read("reason"),
    });
  } catch (error) {
    if (error instanceof LiveAuctionError) return { error: error.message };
    console.error("Could not update event schedule", error);
    return { error: "Could not update the schedule. Refresh the event and try again." };
  }
  revalidatePath(`/admin/auctions/${auctionId}`, "layout");
  revalidatePath("/admin/auctions");
  return { saved: true };
}
