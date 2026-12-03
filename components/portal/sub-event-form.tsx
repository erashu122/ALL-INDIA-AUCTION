"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import { saveSubEventAction, type SubEventActionState } from "@/app/admin/auctions/[auctionId]/sub-events/actions";
import { Alert, Button, Card, Input, Textarea } from "@/components/ui";
import type { DraftFormData } from "./draft-auction-form";

const initialState: SubEventActionState = {};

export function SubEventForm({ auctionId, updatedAt, type, defaultBidStep, item }: {
  auctionId: string;
  updatedAt: string;
  type: DraftFormData["type"];
  defaultBidStep?: string | null;
  item?: DraftFormData["items"][number];
}) {
  const [gst, setGst] = useState(item?.gstApplicable ?? false);
  const [state, submit, pending] = useActionState(saveSubEventAction.bind(null, auctionId, item?.id, updatedAt), initialState);
  const subEventsPath = `/admin/auctions/${auctionId}/sub-events`;
  return (
    <Card className="space-y-4 p-4 sm:p-5">
      <h2 className="text-lg font-semibold">{item ? "Edit sub-event" : "Add sub-event"}</h2>
      {state.error && <Alert variant="danger">{state.error}</Alert>}
      <form className="space-y-4" action={submit} onSubmit={(event) => {
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        if (submitter instanceof HTMLButtonElement && submitter.value === "remove" && !window.confirm("Remove this sub-event from the draft?")) event.preventDefault();
      }}>
        <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1 text-sm font-medium">Lot number<Input name="lotNumber" maxLength={100} defaultValue={item?.lotNumber} required /></label>
          <label className="space-y-1 text-sm font-medium">Item name<Input name="name" maxLength={250} defaultValue={item?.name} required /></label>
          <label className="space-y-1 text-sm font-medium">Quantity<Input name="quantity" type="number" min="0.001" step="0.001" defaultValue={item?.quantity} required /></label>
          <label className="space-y-1 text-sm font-medium">Unit<Input name="unit" maxLength={50} defaultValue={item?.unit} placeholder="e.g. kg" required /></label>
          {type !== "RANK" && <>
            <label className="space-y-1 text-sm font-medium">Starting price<Input name="startingPrice" type="number" min="0" step="0.01" defaultValue={item?.startingPrice ?? ""} /></label>
            <label className="space-y-1 text-sm font-medium">{type === "FORWARD" ? "Bid increment" : "Bid decrement"}<Input name="bidStepAmount" type="number" min="0.01" step="0.01" defaultValue={item?.bidStepAmount ?? ""} placeholder={defaultBidStep ? `Event default ${defaultBidStep}` : undefined} /></label>
          </>}
          <label className="flex min-h-10 items-center gap-2 text-sm"><input name="gstApplicable" type="checkbox" checked={gst} onChange={(event) => setGst(event.target.checked)} /> GST applicable</label>
          {gst && <label className="space-y-1 text-sm font-medium">GST rate (%)<Input name="gstRate" type="number" min="0.01" max="100" step="0.01" defaultValue={item?.gstRate || "18"} required /></label>}
          <label className="space-y-1 text-sm font-medium sm:col-span-2">Description<Textarea name="description" rows={2} maxLength={4_000} defaultValue={item?.description ?? ""} /></label>
        </fieldset>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" name="operation" value="save" disabled={pending}>{pending ? "Saving…" : item ? "Save changes" : "Add sub-event"}</Button>
          {item && <>
            <Link className="text-sm font-medium text-[var(--color-brand-text)] hover:underline" href={subEventsPath}>Cancel edit</Link>
            <Button className="ml-auto" type="submit" name="operation" value="remove" variant="danger" disabled={pending} formNoValidate>Remove</Button>
          </>}
        </div>
      </form>
    </Card>
  );
}
