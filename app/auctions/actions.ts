
"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getAuthenticatedUser } from "@/lib/auth";
import {
  AuctionDraftError,
  createDraftAuction,
  updateDraftAuction,
  validateDraftAuctionForm,
} from "@/services/auction-drafts";

export type DraftActionState = {
  errors?: Record<string, string>;
  error?: string;
};

function getFormValues(formData: FormData) {
  return Object.fromEntries(
    [...formData.entries()].map(([key, value]) => [
      key,
      typeof value === "string" ? value : undefined,
    ]),
  );
}

function getErrorMessage(
  error: unknown,
  fallback: string,
): string {
  if (error instanceof AuctionDraftError) {
    return error.message;
  }

  return fallback;
}

export async function createDraftAction(
  _state: DraftActionState,
  formData: FormData,
): Promise<DraftActionState> {
  const actor = await getAuthenticatedUser();

  if (!actor) {
    return {
      error: "Sign in is required to create an auction.",
    };
  }

  const values = getFormValues(formData);
  const validated = validateDraftAuctionForm(values);

  if (!validated.success) {
    return {
      errors: validated.errors,
    };
  }

  let auction: Awaited<ReturnType<typeof createDraftAuction>>;

  try {
    auction = await createDraftAuction(actor, validated.data);
  } catch (error) {
    console.error("Create auction draft failed:", error);

    return {
      error: getErrorMessage(
        error,
        "Unable to save the auction draft. Please try again.",
      ),
    };
  }

  revalidatePath("/admin/auctions");
  revalidatePath("/admin/approvals");
  revalidatePath(`/admin/auctions/${auction.id}`);

  if (actor.role === "CLIENT") {
    revalidatePath("/client/auctions");
    revalidatePath(`/client/auctions/${auction.id}`);

    redirect(`/client/auctions/${auction.id}`);
  }

  redirect(`/admin/auctions/${auction.id}`);
}

export async function updateDraftAction(
  auctionId: string,
  _state: DraftActionState,
  formData: FormData,
): Promise<DraftActionState> {
  const actor = await getAuthenticatedUser();

  if (!actor) {
    return {
      error: "Sign in is required to update an auction.",
    };
  }

  const values = getFormValues(formData);
  const validated = validateDraftAuctionForm(values);

  if (!validated.success) {
    return {
      errors: validated.errors,
    };
  }

  let auction: Awaited<ReturnType<typeof updateDraftAuction>>;

  try {
    auction = await updateDraftAuction(
      actor,
      auctionId,
      validated.data,
    );
  } catch (error) {
    console.error("Update auction draft failed:", error);

    return {
      error: getErrorMessage(
        error,
        "Unable to update the auction draft. Please try again.",
      ),
    };
  }

  revalidatePath("/admin/auctions");
  revalidatePath("/admin/approvals");
  revalidatePath(`/admin/auctions/${auction.id}`);
  revalidatePath(`/admin/auctions/${auction.id}/edit`);

  if (actor.role === "CLIENT") {
    revalidatePath("/client/auctions");
    revalidatePath(`/client/auctions/${auction.id}`);

    redirect(`/client/auctions/${auction.id}`);
  }

  redirect(`/admin/auctions/${auction.id}`);
}
