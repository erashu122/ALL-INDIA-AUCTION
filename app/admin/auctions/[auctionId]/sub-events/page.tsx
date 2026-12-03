import Link from "next/link";
import { notFound } from "next/navigation";

import { toDraftFormData } from "@/components/portal/draft-auction-form-data";
import { AuctionReviewActions } from "@/components/portal/auction-review-actions";
import { SubEventForm } from "@/components/portal/sub-event-form";
import { SubEventImport } from "@/components/portal/sub-event-import";
import { Badge, Button, Card, EmptyState, Input, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { requirePortalAccess } from "@/lib/auth";
import { getAuthorizedAuctionDraft } from "@/services/auction-drafts";
import { subEventCsvTemplate } from "@/services/sub-event-csv";

export default async function SubEventsPage({ params, searchParams }: {
  params: Promise<{ auctionId: string }>;
  searchParams: Promise<{ q?: string; edit?: string }>;
}) {
  const actor = await requirePortalAccess("admin");
  const [{ auctionId }, filters] = await Promise.all([params, searchParams]);
  const auction = await getAuthorizedAuctionDraft(actor, auctionId);
  if (!auction) notFound();
  const draft = toDraftFormData(auction, false);
  const canEdit = auction.status === "DRAFT";
  const selected = canEdit ? draft.items.find(({ id }) => id === filters.edit) : undefined;
  const query = typeof filters.q === "string" ? filters.q.trim().slice(0, 200) : "";
  const items = draft.items.filter((item) => `${item.lotNumber} ${item.name}`.toLowerCase().includes(query.toLowerCase()));
  const eventPath = `/admin/auctions/${auctionId}`;

  return (
    <section className="mx-auto max-w-6xl space-y-5">
      <Link className="text-sm font-medium text-[var(--color-brand-text)] hover:underline" href={eventPath}>Back to event</Link>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-[var(--color-text-muted)]">{auction.auctionNumber} · {auction.title}</p>
          <h1 className="mt-1 text-3xl font-semibold">Sub-events</h1>
        </div>
        <Badge>{auction.status.replaceAll("_", " ")}</Badge>
      </header>
      <div className={canEdit ? "grid items-start gap-5 lg:grid-cols-[1fr_1.2fr]" : "space-y-4"}>
        {canEdit && <SubEventForm key={`${selected?.id ?? "new"}-${draft.updatedAt}`} auctionId={auctionId} updatedAt={draft.updatedAt} type={draft.type} defaultBidStep={draft.bidStepAmount} item={selected} />}
        <Card className="min-w-0 space-y-3 p-4 sm:p-5">
          <h2 className="text-lg font-semibold">Lots in this event <span className="text-sm font-normal text-[var(--color-text-muted)]">({draft.items.length})</span></h2>
          {draft.items.length > 0 && <form className="flex items-center gap-2" action={`${eventPath}/sub-events`}>
            <Input type="search" name="q" defaultValue={query} aria-label="Search lots" placeholder="Search lot number or item name" />
            <Button type="submit" variant="outline">Search</Button>
            {query && <Link className="text-sm text-[var(--color-brand-text)] hover:underline" href={`${eventPath}/sub-events`}>Clear</Link>}
          </form>}
          {items.length ? <div className="max-h-[32rem] overflow-auto"><Table>
            <TableHeader><TableRow><TableHead>Lot</TableHead><TableHead>Item</TableHead><TableHead>Quantity</TableHead>{canEdit && <TableHead><span className="sr-only">Actions</span></TableHead>}</TableRow></TableHeader>
            <TableBody>{items.map((item) => <TableRow key={item.id}>
              <TableCell>{item.lotNumber}</TableCell><TableCell>{item.name}</TableCell><TableCell>{item.quantity} {item.unit}</TableCell>
              {canEdit && <TableCell><Link className="font-medium text-[var(--color-brand-text)] hover:underline" href={`${eventPath}/sub-events?edit=${item.id}${query ? `&q=${encodeURIComponent(query)}` : ""}`}>Edit</Link></TableCell>}
            </TableRow>)}</TableBody>
          </Table></div> : <EmptyState title={query ? "No matching lots" : "No sub-events yet"} description={query ? "Try a different lot number or item name." : "Add at least one sub-event before submitting this event for review."} />}
          {canEdit && draft.items.length > 0 && <div className="border-t border-[var(--color-border)]">
            <AuctionReviewActions auctionId={auctionId} portal="admin" status="DRAFT" />
          </div>}
        </Card>
      </div>
      {canEdit && <SubEventImport auctionId={auctionId} updatedAt={draft.updatedAt} template={subEventCsvTemplate} />}
    </section>
  );
}
