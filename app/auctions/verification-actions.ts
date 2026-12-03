"use server";

import { revalidatePath } from "next/cache";
import { getAuthenticatedUser } from "@/lib/auth";
import { reviewVendorVerification, submitVendorVerification, VendorVerificationError } from "@/services/vendor-verification";
import { VendorParticipationError } from "@/services/vendor-participation";

export type VerificationActionState = { error?: string; message?: string };

export async function vendorDocumentAction(auctionId: string, _state: VerificationActionState, form: FormData): Promise<VerificationActionState> {
  const actor = await getAuthenticatedUser();
  const file = form.get("document");
  if (!actor || !(file instanceof File)) return { error: "Sign in and select a PDF document." };
  try {
    await submitVendorVerification(actor, auctionId, file);
    revalidatePath(`/vendor/auctions/${auctionId}`);
    return { message: "Document submitted for review." };
  } catch (error) {
    if (error instanceof VendorVerificationError || error instanceof VendorParticipationError) return { error: error.message };
    console.error("Vendor document upload failed:", error);
    return { error: "Unable to submit the document. Try again." };
  }
}

export async function reviewDocumentAction(auctionId: string, participationId: string, updatedAt: string, _state: VerificationActionState, form: FormData): Promise<VerificationActionState> {
  const actor = await getAuthenticatedUser();
  const decision = form.get("decision");
  if (!actor || (decision !== "approve" && decision !== "reject")) return { error: "Choose an approval or rejection." };
  try {
    await reviewVendorVerification(actor, auctionId, participationId, updatedAt, decision, String(form.get("reason") ?? ""));
    revalidatePath(`/admin/auctions/${auctionId}/verification`);
    return { message: decision === "approve" ? "Document approved." : "Document returned to the vendor." };
  } catch (error) {
    if (error instanceof VendorVerificationError) return { error: error.message };
    console.error("Vendor document review failed:", error);
    return { error: "Unable to review the document. Try again." };
  }
}
