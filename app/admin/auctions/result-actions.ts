"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getAuthenticatedUser } from "@/lib/auth";
import { declareLiveAuctionResults, LiveAuctionError } from "@/services/live-auctions";

export type DeclareResultsState = { error?: string };

export async function declareResultsAction(auctionId: string): Promise<DeclareResultsState> {
  const actor = await getAuthenticatedUser();
  if (!actor) return { error: "Sign in again to declare results." };

  try {
    await declareLiveAuctionResults(actor, auctionId);
  } catch (error) {
    if (error instanceof LiveAuctionError) return { error: error.message };
    console.error("Could not declare auction results", error);
    return { error: "Results could not be declared. Refresh and check the auction status." };
  }
  revalidatePath(`/admin/auctions/${auctionId}`);
  revalidatePath("/admin/auctions");
  revalidatePath("/vendor/won");
  redirect(`/admin/auctions/${auctionId}`);
}
