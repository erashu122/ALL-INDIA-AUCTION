"use client";

import { useActionState } from "react";

import { importSubEventsAction, type SubEventImportState } from "@/app/admin/auctions/[auctionId]/sub-events/actions";
import { Alert, Button, Card, Input } from "@/components/ui";

const initial: SubEventImportState = {};
export function SubEventImport({ auctionId, updatedAt, template }: { auctionId: string; updatedAt: string; template: string }) {
  const [state, action, pending] = useActionState(importSubEventsAction.bind(null, auctionId, updatedAt), initial);
  return (
    <Card className="space-y-3">
      <h2 className="text-lg font-semibold">Upload sub-events</h2>
      <p className="text-sm text-[var(--color-text-muted)]">Import up to 1,000 new lots from a CSV file. Use the template to include quantity, pricing, bid steps and GST.</p>
      <a className="inline-block text-sm font-medium text-[var(--color-brand-text)] hover:underline" href={`data:text/csv;charset=utf-8,${encodeURIComponent(template)}`} download="sub-events-template.csv">Download CSV template</a>
      <form action={action} className="flex flex-wrap items-center gap-3">
        <Input aria-label="Choose sub-event CSV" className="w-full sm:w-auto" name="file" type="file" accept=".csv,text/csv" required disabled={pending} />
        <Button type="submit" disabled={pending}>{pending ? "Importing…" : "Import lots"}</Button>
      </form>
      {state.error && <Alert variant="danger">{state.error}</Alert>}
      {state.count !== undefined && <Alert variant="success">Imported {state.count} {state.count === 1 ? "lot" : "lots"}.</Alert>}
    </Card>
  );
}
