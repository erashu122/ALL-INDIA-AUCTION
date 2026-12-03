"use client";

import { useActionState } from "react";
import { reviewDocumentAction, vendorDocumentAction } from "@/app/auctions/verification-actions";
import { Alert, Button, Input } from "@/components/ui";

export function SubmitVerificationDocument({ auctionId }: { auctionId: string }) {
  const [state, action, pending] = useActionState(vendorDocumentAction.bind(null, auctionId), {});
  return (
    <form action={action} className="mt-4 grid max-w-md gap-3">
      <label className="grid gap-1 text-sm">Verification document (PDF, up to 1 MB)<Input type="file" accept=".pdf,application/pdf" name="document" required /></label>
      {state.error && <Alert variant="danger">{state.error}</Alert>}
      {state.message && <p role="status" className="text-sm">{state.message}</p>}
      <Button type="submit" disabled={pending}>{pending ? "Submitting…" : "Submit for verification"}</Button>
    </form>
  );
}

export function ReviewVerificationDocument({ auctionId, participationId, updatedAt }: { auctionId: string; participationId: string; updatedAt: string }) {
  const [state, action, pending] = useActionState(reviewDocumentAction.bind(null, auctionId, participationId, updatedAt), {});
  return (
    <form action={action} className="grid gap-2">
      <label className="grid gap-1 text-sm">Reason if rejected<Input name="reason" maxLength={500} /></label>
      {state.error && <Alert variant="danger">{state.error}</Alert>}
      {state.message && <p role="status" className="text-sm">{state.message}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending} name="decision" value="approve">Approve</Button>
        <Button type="submit" disabled={pending} name="decision" value="reject" variant="outline">Reject</Button>
      </div>
    </form>
  );
}
