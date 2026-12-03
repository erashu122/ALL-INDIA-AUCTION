"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";

import { Alert, Badge, Button, Card, Input, Select, Textarea } from "@/components/ui";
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

export function AdminAuctionControls({ auctionId, timezone, finished, lots, notice }: {
  auctionId: string;
  timezone: string;
  finished: boolean;
  lots: { id: string; lotNumber: string; name: string; endsAt: string; closed: boolean; bidCount: number }[];
  notice: { message: string } | null;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [mode, setMode] = useState("minutes");
  const shown = lots.filter((lot) => `${lot.lotNumber} ${lot.name}`.toLowerCase().includes(query.trim().toLowerCase()));
  const shownOpen = shown.filter((lot) => !lot.closed);
  const chosen = lots.filter((lot) => !lot.closed && selected.has(lot.id));
  function selectLots(ids: string[], include: boolean) {
    setSelected((previous) => {
      const next = new Set(previous);
      for (const id of ids) { if (include) next.add(id); else next.delete(id); }
      return next;
    });
  }
  const [extension, extend, extending] = useLiveControl(auctionId, (form) => {
    const lotIds = form.getAll("lot").filter((value): value is string => typeof value === "string");
    const reason = String(form.get("reason") ?? "");
    return form.get("mode") === "deadline"
      ? { type: "extend-to", lotIds, closesAt: String(form.get("closesAt") ?? ""), reason }
      : { type: "extend", lotIds, minutes: Number(form.get("minutes")), reason };
  });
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
      <Card id="lot-deadlines" className="scroll-mt-24 space-y-4">
        <div>
          <h2 className="text-lg font-semibold">Lot deadlines</h2>
          {!finished && <p className="mt-1 text-sm text-slate-600">Select open lots to extend their closing time.</p>}
        </div>
        <form action={extend} className="space-y-4">
          {chosen.map(({ id }) => <input key={id} type="hidden" name="lot" value={id} />)}
          <Input type="search" aria-label="Search lots for extension" placeholder="Search lot number or item" value={query} onChange={(event) => setQuery(event.target.value)} />
          {!finished && <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" disabled={extending || !shownOpen.length}
              checked={shownOpen.length > 0 && shownOpen.every(({ id }) => selected.has(id))}
              onChange={(event) => selectLots(shownOpen.map(({ id }) => id), event.target.checked)} /> Select all open lots shown</label>
            <span className="text-[var(--color-text-muted)]">{chosen.length} selected</span>
          </div>}
          <fieldset className="max-h-72 divide-y divide-slate-200 overflow-y-auto rounded-lg border border-slate-200">
            <legend className="sr-only">Lots</legend>
            {shown.map((lot) => (
              <label className="flex flex-wrap items-start justify-between gap-2 px-3 py-3" key={lot.id}>
                <span className="flex items-start gap-3">
                  {!finished && <input type="checkbox" checked={!lot.closed && selected.has(lot.id)} onChange={(event) => selectLots([lot.id], event.target.checked)} disabled={lot.closed || extending} className="mt-1 size-4 accent-teal-700" />}
                  <span><span className="block font-medium">{lot.lotNumber} · {lot.name}</span><span className="block text-sm text-slate-600">{lot.endsAt}</span></span>
                </span>
                <Badge variant={lot.closed ? "neutral" : "success"}>{lot.closed ? "Closed" : `${lot.bidCount} bids`}</Badge>
              </label>
            ))}
            {!shown.length && <p className="p-3 text-sm text-slate-600">{query ? "No matching lots." : "No active lots."}</p>}
          </fieldset>
          {!finished && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-sm font-medium"><span>Extension method</span><Select name="mode" value={mode} onChange={(event) => setMode(event.target.value)}><option value="minutes">Add minutes to each deadline</option><option value="deadline">Set the same close time</option></Select></label>
                {mode === "deadline" ? <label className="space-y-1 text-sm font-medium"><span>New close time ({timezone})</span><Input name="closesAt" type="datetime-local" step="any" required /></label>
                  : <label className="space-y-1 text-sm font-medium"><span>Add minutes</span><Input name="minutes" type="number" min={1} max={1440} required /></label>}
                <label className="space-y-1 text-sm font-medium sm:col-span-2"><span>Reason</span><Input name="reason" maxLength={300} required /></label>
              </div>
              <Button type="submit" disabled={extending || !chosen.length}>{extending ? "Saving…" : "Extend selected lots"}</Button>
            </>
          )}
          <ActionFeedback state={extension} success="Lot deadlines updated." />
        </form>
      </Card>
      <Card id="announcement" className="scroll-mt-24 space-y-4">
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
