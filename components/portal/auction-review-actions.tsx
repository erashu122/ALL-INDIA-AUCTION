"use client";

import { useActionState } from "react";

import {
  approveAuctionAction,
  publishAuctionAction,
  rejectAuctionAction,
  reopenAuctionAction,
  startReviewAction,
  submitAuctionAction,
  type ReviewActionState,
} from "@/app/auctions/review-actions";
import { Alert, Button, Textarea } from "@/components/ui";

const initialState: ReviewActionState = {};

export function AuctionReviewActions({
  auctionId,
  portal,
  status,
  gmbApprovalRequired = true,
}: {
  auctionId: string;
  portal: "admin" | "client";
  status: string;
  gmbApprovalRequired?: boolean;
}) {
  const action =
    portal === "client"
      ? status === "DRAFT"
        ? submitAuctionAction.bind(null, auctionId)
        : reopenAuctionAction.bind(null, auctionId)
      : status === "DRAFT"
        ? submitAuctionAction.bind(null, auctionId)
        : status === "SUBMITTED"
          ? startReviewAction.bind(null, auctionId)
          : status === "UNDER_REVIEW"
            ? approveAuctionAction.bind(null, auctionId)
            : status === "REJECTED" ? reopenAuctionAction.bind(null, auctionId) : publishAuctionAction.bind(null, auctionId);

  const [state, formAction, pending] = useActionState(
    action,
    initialState,
  );

  const canReject =
    portal === "admin" && status === "UNDER_REVIEW";

  const canAct =
    (portal === "client" &&
      (status === "DRAFT" || status === "REJECTED")) ||
    (portal === "admin" &&
      (status === "DRAFT" ||
        status === "SUBMITTED" ||
        status === "UNDER_REVIEW" ||
        status === "APPROVED" || status === "REJECTED"));

  if (!canAct) {
    return null;
  }

  const skipGmbApproval = portal === "admin" && status === "DRAFT" && !gmbApprovalRequired;
  return (
    <div className="mt-5 space-y-3">
      {state.error ? (
        <Alert variant="danger">{state.error}</Alert>
      ) : null}

      <form action={formAction}>
        {skipGmbApproval && <input type="hidden" name="skipGmbApproval" value="true" />}
        <Button disabled={pending} type="submit">
          {portal === "client"
            ? status === "DRAFT"
              ? "Submit for review"
              : "Edit and resubmit"
            : status === "DRAFT"
              ? skipGmbApproval ? "Mark ready for publishing" : "Submit for GMB approval"
              : status === "SUBMITTED"
                ? "Start review"
                : status === "UNDER_REVIEW"
                  ? "Approve event"
                  : status === "REJECTED" ? "Reopen event draft" : "Publish event"}
        </Button>
      </form>

      {canReject ? (
        <RejectForm auctionId={auctionId} />
      ) : null}
    </div>
  );
}

function RejectForm({ auctionId }: { auctionId: string }) {
  const [state, action, pending] = useActionState(
    rejectAuctionAction.bind(null, auctionId),
    initialState,
  );

  return (
    <form
      action={action}
      className="space-y-3 border-t border-[var(--color-border)] pt-4"
    >
      <label className="block text-sm font-medium">
        Rejection reason
        <Textarea
          maxLength={2000}
          name="reason"
          required
          rows={3}
        />
      </label>

      {state.error ? (
        <Alert variant="danger">{state.error}</Alert>
      ) : null}

      <Button
        disabled={pending}
        type="submit"
        variant="danger"
      >
        Reject auction
      </Button>
    </form>
  );
}
