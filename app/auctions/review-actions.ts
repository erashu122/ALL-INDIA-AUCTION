"use server";

import { redirect } from "next/navigation";

import { getAuthenticatedUser } from "@/lib/auth";
import {
  approveAuction,
  AuctionReviewError,
  rejectAuction,
  returnRejectedAuctionToDraft,
  startAuctionReview,
  submitAuctionForReview,
} from "@/services/auction-review";
import { publishAuction } from "@/services/auction-publishing";

export type ReviewActionState = {
  error?: string;
};

async function actorOrError() {
  const actor = await getAuthenticatedUser();

  if (!actor) {
    throw new AuctionReviewError("Sign in is required.");
  }

  return actor;
}

export async function submitAuctionAction(
  auctionId: string,
  _state: ReviewActionState,
  _formData: FormData,
): Promise<ReviewActionState> {
  void _state;

  let destination: string;
  try {
    const actor = await actorOrError();

    await submitAuctionForReview(actor, auctionId, _formData.get("skipGmbApproval") === "true");

    destination = actor.role === "CLIENT"
      ? `/client/auctions/${auctionId}`
      : `/admin/auctions/${auctionId}`;
  } catch (error) {
    return {
      error:
        error instanceof AuctionReviewError
          ? error.message
          : "Unable to submit this auction.",
    };
  }
  redirect(destination);
}

export async function reopenAuctionAction(
  auctionId: string,
  _state: ReviewActionState,
  _formData: FormData,
): Promise<ReviewActionState> {
  void _state;
  void _formData;

  let destination: string;
  try {
    const actor = await actorOrError();
    await returnRejectedAuctionToDraft(actor, auctionId);
    destination = actor.role === "CLIENT" ? `/client/auctions/${auctionId}/edit` : `/admin/auctions/${auctionId}/sub-events`;
  } catch (error) {
    return {
      error:
        error instanceof AuctionReviewError
          ? error.message
          : "Unable to reopen this auction.",
    };
  }
  redirect(destination);
}

export async function startReviewAction(
  auctionId: string,
  _state: ReviewActionState,
  _formData: FormData,
): Promise<ReviewActionState> {
  void _state;
  void _formData;

  try {
    await startAuctionReview(
      await actorOrError(),
      auctionId,
    );
  } catch (error) {
    return {
      error:
        error instanceof AuctionReviewError
          ? error.message
          : "Unable to start review.",
    };
  }
  redirect(`/admin/auctions/${auctionId}`);
}

export async function approveAuctionAction(
  auctionId: string,
  _state: ReviewActionState,
  _formData: FormData,
): Promise<ReviewActionState> {
  void _state;
  void _formData;

  try {
    await approveAuction(
      await actorOrError(),
      auctionId,
    );
  } catch (error) {
    return {
      error:
        error instanceof AuctionReviewError
          ? error.message
          : "Unable to approve this auction.",
    };
  }
  redirect(`/admin/auctions/${auctionId}`);
}

export async function rejectAuctionAction(
  auctionId: string,
  _state: ReviewActionState,
  formData: FormData,
): Promise<ReviewActionState> {
  try {
    await rejectAuction(
      await actorOrError(),
      auctionId,
      String(formData.get("reason") ?? ""),
    );
  } catch (error) {
    return {
      error:
        error instanceof AuctionReviewError
          ? error.message
          : "Unable to reject this auction.",
    };
  }
  redirect(`/admin/auctions/${auctionId}`);
}

export async function publishAuctionAction(
  auctionId: string,
  _state: ReviewActionState,
  _formData: FormData,
): Promise<ReviewActionState> {
  void _state;
  void _formData;

  try {
    await publishAuction(
      await actorOrError(),
      auctionId,
    );
  } catch (error) {
    return {
      error:
        error instanceof AuctionReviewError
          ? error.message
          : "Unable to publish this auction.",
    };
  }
  redirect(`/admin/auctions/${auctionId}`);
}
