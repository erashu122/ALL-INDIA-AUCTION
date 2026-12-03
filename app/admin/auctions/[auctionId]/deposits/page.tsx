import Link from "next/link";
import { notFound } from "next/navigation";

import { EmdInstructionsForm } from "@/components/portal/emd-instructions-form";
import { EmdRecordList } from "@/components/portal/emd-record-list";
import { Button, Card, Select, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { requirePortalAccess } from "@/lib/auth";
import { getAuthorizedAuctionDraft } from "@/services/auction-drafts";
import { reportPageIndex } from "@/services/admin-reports";
import { listEmdRecords, parseEmdStatus } from "@/services/emd";
import { liveAuctionStatuses } from "@/services/auction-live-state";

export default async function EventDepositsPage({ params, searchParams }: {
  params: Promise<{ auctionId: string }>;
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  const actor = await requirePortalAccess("admin");
  const [{ auctionId }, query] = await Promise.all([params, searchParams]);
  const event = await getAuthorizedAuctionDraft(actor, auctionId);
  if (!event) notFound();
  const status = parseEmdStatus(query.status);
  const page = reportPageIndex(query.page);
  const { records } = await listEmdRecords(actor, { auctionId, status, offset: page * 25, limit: 26 });
  const eventPath = `/admin/auctions/${auctionId}`;
  const href = (index: number) => `${eventPath}/deposits?page=${index + 1}${status ? `&status=${status}` : ""}`;
  const canManageInstructions = event.emdRequired && event.type !== "RANK" && event.scheduledEndAt > new Date()
    && ["DRAFT", "SUBMITTED", "UNDER_REVIEW", "APPROVED", ...liveAuctionStatuses].includes(event.status);

  return (
    <div className="space-y-5">
      <Card className="space-y-3">
        <h2 className="text-lg font-semibold">Event EMD</h2>
        <p className="text-sm text-[var(--color-text-muted)]">{event.emdRequired ? `Required deposit per participating party · ${event.emdCurrency ?? event.currency} ${event.emdAmount?.toFixed(2) ?? "pending"}` : "This event has no required deposit."}</p>
        {event.status === "DRAFT" && <Link href={`${eventPath}/edit`} className="text-sm font-medium text-[var(--color-brand-text)] hover:underline">Edit event EMD amount</Link>}
      </Card>
      {canManageInstructions && <EmdInstructionsForm auctionId={auctionId} instructions={event.securityDepositRequirement} />}
      {event.emdRequired && <section className="space-y-3" aria-label="Event deposits">
        <form className="flex flex-wrap items-end gap-3" action={`${eventPath}/deposits`}>
          <label className="space-y-1 text-sm font-medium"><span>Deposit status</span><Select name="status" defaultValue={status ?? ""}>
            <option value="">All statuses</option><option value="PENDING">Awaiting vendor</option><option value="SUBMITTED">Awaiting verification</option>
            <option value="VERIFIED">Verified</option><option value="REJECTED">Rejected</option><option value="REFUNDED">Refunded</option>
          </Select></label>
          <Button type="submit" variant="outline">Filter deposits</Button>
        </form>
        <EmdRecordList admin records={records.slice(0, 25)} />
        <nav aria-label="Deposit pages" className="flex gap-4 text-sm font-medium text-[var(--color-brand-text)]">
          {page > 0 && <Link href={href(page - 1)}>Previous page</Link>}{records.length > 25 && <Link href={href(page + 1)}>Next page</Link>}
        </nav>
      </section>}
      <Card>
        <h2 className="mb-3 text-lg font-semibold">GST by lot</h2>
        <div className="max-h-[26rem] overflow-auto">
          <Table><TableHeader><TableRow><TableHead>Lot</TableHead><TableHead>Item</TableHead><TableHead>GST</TableHead>{event.status === "DRAFT" && <TableHead>Settings</TableHead>}</TableRow></TableHeader>
            <TableBody>{event.items.map((lot) => <TableRow key={lot.id}><TableCell>{lot.lotNumber}</TableCell><TableCell>{lot.name}</TableCell>
              <TableCell>{lot.gstApplicable ? `${lot.gstRate?.toString() ?? "Pending"}%` : "No GST"}</TableCell>
              {event.status === "DRAFT" && <TableCell><Link className="text-[var(--color-brand-text)] hover:underline" href={`${eventPath}/sub-events?edit=${lot.id}`}>Edit lot GST</Link></TableCell>}
            </TableRow>)}</TableBody>
          </Table>
        </div>
      </Card>
    </div>
  );
}
