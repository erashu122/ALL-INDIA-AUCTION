"use server";

import { revalidatePath } from "next/cache";

import { getAuthenticatedUser } from "@/lib/auth";
import { EmdError, updateEmdInstructions } from "@/services/emd";

export type EmdInstructionsState = { error?: string; saved?: boolean };

export async function saveEmdInstructionsAction(auctionId: string, _previous: EmdInstructionsState, formData: FormData): Promise<EmdInstructionsState> {
  const user = await getAuthenticatedUser();
  if (!user) return { error: "Sign in to update EMD instructions." };
  try {
    await updateEmdInstructions(user, auctionId, String(formData.get("instructions") ?? ""));
  } catch (error) {
    if (error instanceof EmdError) return { error: error.message };
    console.error("Could not update EMD instructions", error);
    return { error: "Could not save the instructions. Refresh the event and try again." };
  }
  revalidatePath(`/admin/auctions/${auctionId}`);
  revalidatePath("/vendor/payments");
  return { saved: true };
}
