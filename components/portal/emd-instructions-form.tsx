"use client";

import { useActionState, useState } from "react";

import { saveEmdInstructionsAction, type EmdInstructionsState } from "@/app/admin/payments/actions";
import { Alert, Button, Card, Textarea } from "@/components/ui";

const initialState: EmdInstructionsState = {};

export function EmdInstructionsForm({ auctionId, instructions }: { auctionId: string; instructions: string | null }) {
  const [value, setValue] = useState(instructions ?? "");
  const [state, action, pending] = useActionState(saveEmdInstructionsAction.bind(null, auctionId), initialState);
  return (
    <Card className="mx-auto max-w-5xl space-y-3">
      <h2 className="text-lg font-semibold">EMD payment instructions</h2>
      <form className="space-y-3" action={action}>
        <label className="block space-y-1 text-sm">
          <span>Enter the approved payment method, beneficiary details and any payment deadline for this event.</span>
          <Textarea name="instructions" value={value} onChange={(event) => setValue(event.target.value)} maxLength={2_000} rows={4} disabled={pending}
            placeholder="Beneficiary name, bank, account number and IFSC, or other organizer-approved instructions" />
        </label>
        <Button size="sm" type="submit" disabled={pending}>{pending ? "Saving…" : "Save payment instructions"}</Button>
        {state.saved && value.trim() === (instructions ?? "") && <Alert variant="success">Payment instructions saved.</Alert>}
        {state.error && <Alert variant="danger">{state.error}</Alert>}
      </form>
    </Card>
  );
}
