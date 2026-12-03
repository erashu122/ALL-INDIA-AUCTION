"use client";

import { useActionState, useState } from "react";

import { saveEventScheduleAction, type ScheduleState } from "@/app/admin/auctions/[auctionId]/schedule/actions";
import { Alert, Button, Input } from "@/components/ui";

const initialState: ScheduleState = {};

export function EventScheduleForm({ auctionId, updatedAt, settings }: {
  auctionId: string; updatedAt: string;
  settings: { start: string; end: string; timezone: string; allowAuto: boolean; enabled: boolean; trigger: number; duration: number; limit: number | null };
}) {
  const [enabled, setEnabled] = useState(settings.enabled);
  const [state, save, pending] = useActionState(saveEventScheduleAction.bind(null, auctionId, updatedAt), initialState);
  return (
    <form action={save} className="space-y-4">
      <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1 text-sm font-medium">Start<Input key={settings.start} name="start" type="datetime-local" step="any" defaultValue={settings.start} required /></label>
        <label className="space-y-1 text-sm font-medium">End<Input key={settings.end} name="end" type="datetime-local" step="any" defaultValue={settings.end} required /></label>
        <label className="space-y-1 text-sm font-medium">Event time zone<Input name="timezone" list="event-timezones" defaultValue={settings.timezone} required maxLength={80} />
          <datalist id="event-timezones">{["Asia/Kolkata", "UTC", "Asia/Dubai", "Asia/Singapore", "Europe/London", "America/New_York"].map((zone) => <option key={zone} value={zone} />)}</datalist>
        </label>
        {settings.allowAuto && <label className="flex items-center gap-2 self-end text-sm font-medium"><input type="checkbox" name="enabled" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} /> Automatic extensions</label>}
        {settings.allowAuto && enabled && <div className="grid gap-3 sm:col-span-2 sm:grid-cols-3">
          <label className="space-y-1 text-sm font-medium">Trigger window (min)<Input name="trigger" type="number" min={1} max={1440} required defaultValue={settings.trigger} /></label>
          <label className="space-y-1 text-sm font-medium">Add per extension (min)<Input name="duration" type="number" min={1} max={1440} required defaultValue={settings.duration} /></label>
          <label className="space-y-1 text-sm font-medium">Max extensions per event<Input name="limit" type="number" min={1} max={1000} defaultValue={settings.limit ?? ""} placeholder="No limit" /></label>
        </div>}
        <label className="space-y-1 text-sm font-medium sm:col-span-2">Reason for change<Input name="reason" required maxLength={300} /></label>
      </fieldset>
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save event schedule"}</Button>
      {state.error && <Alert variant="danger">{state.error}</Alert>}
      {state.saved && <Alert variant="success">Event schedule saved.</Alert>}
    </form>
  );
}
