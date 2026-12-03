"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef } from "react";

import { Alert, Badge, Button, Card, Input, Textarea } from "@/components/ui";
import type { LiveControlCommand } from "@/services/admin-live-auctions";

type ControlState = { error?: string; saved?: boolean };

function useLiveControl(auctionId: string, createCommand: (form: FormData) => LiveControlCommand) {
  const router = useRouter();
  const pendingRequest = useRef<{ payload: string; id: string } | null>(null);
  return useActionState<ControlState, FormData>(async (_state, formData) => {
    const command = createCommand(formData);
    const payload = JSON.stringify(command);
    if (pendingRequest.current?.payload !== payload) pendingRequest.current = { payload, id: crypto.randomUUID() };
    try {
      const response = await fetch(`/api/admin/live/${auctionId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...command, requestId: pendingRequest.current.id }),
        signal: AbortSignal.timeout(15_000),
      });
      const result = await response.json();
      if (response.status < 500) pendingRequest.current = null;
      if (!response.ok) return { error: result.error };
      router.refresh();
      return { saved: true };
    } catch {
      return { error: "Update could not be confirmed. Check the activity log before retrying." };
    }
  }, {});
}

function ActionFeedback({ state, success }: { state: ControlState; success: string }) {
  if (state.error) return <Alert variant="danger">{state.error}</Alert>;
  return state.saved ? <Alert variant="success">{success}</Alert> : null;
}

export function AdminAuctionControls({ auctionId, finished, lots, notice }: {
  auctionId: string;
  finished: boolean;
  lots: { id: string; lotNumber: string; name: string; endsAt: string; closed: boolean; bidCount: number }[];
  notice: { message: string } | null;
}) {
  const router = useRouter();
  const [extension, extend, extending] = useLiveControl(auctionId, (form) => ({
    type: "extend", lotIds: form.getAll("lot").filter((value): value is string => typeof value === "string"),
    minutes: Number(form.get("minutes")), reason: String(form.get("reason") ?? ""),
  }));
  const [announcement, publish, publishing] = useLiveControl(auctionId, (form) => ({
    type: "notice", message: String(form.get("message") ?? ""),
  }));
  const [cleared, clear, clearing] = useLiveControl(auctionId, () => ({ type: "clear-notice" }));

  useEffect(() => {
    if (finished) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [finished, router]);

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <Card className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold">Lot deadlines</h2>
          {!finished && <p className="mt-1 text-sm text-slate-600">Select open lots to extend their closing time.</p>}
        </div>
        <form action={extend} className="space-y-4">
          <fieldset className="max-h-72 divide-y divide-slate-200 overflow-y-auto rounded-lg border border-slate-200">
            <legend className="sr-only">Lots</legend>
            {lots.map((lot) => (
              <label className="flex flex-wrap items-start justify-between gap-2 px-3 py-3" key={lot.id}>
                <span className="flex items-start gap-3">
                  {!finished && <input type="checkbox" name="lot" value={lot.id} disabled={lot.closed || extending} className="mt-1 size-4 accent-teal-700" />}
                  <span><span className="block font-medium">{lot.lotNumber} · {lot.name}</span><span className="block text-sm text-slate-600">{lot.endsAt}</span></span>
                </span>
                <Badge variant={lot.closed ? "neutral" : "success"}>{lot.closed ? "Closed" : `${lot.bidCount} bids`}</Badge>
              </label>
            ))}
            {!lots.length && <p className="p-3 text-sm text-slate-600">No active lots.</p>}
          </fieldset>
          {!finished && (
            <>
              <div className="grid gap-3 sm:grid-cols-[9rem_1fr]">
                <label className="space-y-1 text-sm font-medium"><span>Add minutes</span><Input name="minutes" type="number" min={1} max={1440} required /></label>
                <label className="space-y-1 text-sm font-medium"><span>Reason</span><Input name="reason" maxLength={300} required /></label>
              </div>
              <Button type="submit" disabled={extending || !lots.some((lot) => !lot.closed)}>{extending ? "Saving…" : "Extend selected lots"}</Button>
            </>
          )}
          <ActionFeedback state={extension} success="Lot deadlines updated." />
        </form>
      </Card>
      <Card className="space-y-4">
        <h2 className="text-lg font-semibold">Bidder announcement</h2>
        {notice ? <Alert variant="info" className="whitespace-pre-wrap break-words">{notice.message}</Alert>
          : <p className="text-sm text-slate-600">No announcement is active.</p>}
        {!finished && (
          <>
            <form action={publish} className="space-y-3">
              <label className="block space-y-1 text-sm font-medium"><span>Message for eligible bidders</span><Textarea name="message" rows={3} maxLength={500} required /></label>
              <Button type="submit" disabled={publishing || clearing}>{publishing ? "Publishing…" : notice ? "Replace announcement" : "Publish announcement"}</Button>
            </form>
            {notice && <form action={clear}><Button type="submit" variant="outline" disabled={clearing || publishing}>{clearing ? "Clearing…" : "Clear announcement"}</Button></form>}
          </>
        )}
        <ActionFeedback state={announcement} success="Announcement published." />
        <ActionFeedback state={cleared} success="Announcement cleared." />
      </Card>
    </div>
  );
}
