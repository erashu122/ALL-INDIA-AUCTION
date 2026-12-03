"use client";

import { useActionState } from "react";

import { approveParticipationAction, rejectParticipationAction, type ParticipationReviewActionState } from "@/app/admin/participations/actions";
import { Alert, Button, Textarea } from "@/components/ui";

const initial: ParticipationReviewActionState = {};
export function ParticipationReviewActions({ participationId, status }: { participationId: string; status: string }) {
  const [approveState, approve, approving] = useActionState(approveParticipationAction.bind(null, participationId), initial);
  const [rejectState, reject, rejecting] = useActionState(rejectParticipationAction.bind(null, participationId), initial);
  if (status !== "SUBMITTED") return null;
  const error = approveState.error ?? rejectState.error;
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      <form action={approve}><Button disabled={approving || rejecting} size="sm" type="submit">Approve</Button></form>
      <form action={reject} className="flex gap-2">
        <Textarea className="min-h-9 w-52" maxLength={2000} name="reason" placeholder="Rejection reason" aria-label="Rejection reason" required rows={1} />
        <Button disabled={rejecting || approving} size="sm" type="submit" variant="danger">Reject</Button>
      </form>
      {error && <Alert variant="danger">{error}</Alert>}
    </div>
  );
}
