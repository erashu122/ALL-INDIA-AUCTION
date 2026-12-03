"use client";

import { useActionState } from "react";

import { declareResultsAction } from "@/app/admin/auctions/result-actions";
import { Alert, Button } from "@/components/ui";

export function DeclareAuctionResults({ auctionId }: { auctionId: string }) {
  const [state, action, pending] = useActionState(declareResultsAction.bind(null, auctionId), {});
  return (
    <form action={action} className="space-y-3">
      <Button type="submit" disabled={pending}>{pending ? "Declaring…" : "Declare results"}</Button>
      {state.error && <Alert variant="danger">{state.error}</Alert>}
    </form>
  );
}
