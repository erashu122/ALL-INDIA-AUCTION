import Link from "next/link";

import { Button, Card, EmptyState, Select, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { requirePortalAccess } from "@/lib/auth";
import { getAdminReportRows, listReportAuctions, parseReportAuction, parseReportView, reportPageIndex, reports } from "@/services/admin-reports";

const pageSize = 50;
export type AdminReportParams = { view?: string; auction?: string; page?: string };

export async function AdminReportWorkspace({ params, bidsOnly = false, eventId }: { params: AdminReportParams; bidsOnly?: boolean; eventId?: string }) {
  const user = await requirePortalAccess("admin");
  const view = bidsOnly ? "bids" : parseReportView(params.view) ?? "summary";
  const report = reports[view];
  const page = reportPageIndex(params.page);
  const auctionId = eventId ?? parseReportAuction(params.auction);
  const [entries, auctions] = await Promise.all([
    getAdminReportRows(user, view, { auctionId, offset: page * pageSize, limit: pageSize + 1 }),
    eventId ? [] : listReportAuctions(user),
  ]);
  const path = eventId ? `/admin/auctions/${eventId}/reports` : bidsOnly ? "/admin/bids" : "/admin/reports";
  const query = new URLSearchParams({ view });
  if (auctionId) query.set("auction", auctionId);
  const pageHref = (index: number) => {
    const filters = new URLSearchParams(query);
    filters.set("page", String(index + 1));
    return `${path}?${filters}`;
  };
  const entriesOnPage = entries.slice(0, pageSize);

  return (
    <section className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{eventId ? "Event reports" : bidsOnly ? "Bid history" : "Auction reports"}</h1>
          <p className="mt-2 text-sm text-slate-600">
            {bidsOnly ? "Review recorded bids by auction, vendor, lot and sequence." : "Review auction activity, participation, declared awards and deposits."}
          </p>
        </div>
        <a className="text-sm font-semibold text-teal-800 underline-offset-4 hover:underline" href={`/api/admin/reports?${query}`} download>Export CSV</a>
      </header>
      {!bidsOnly && (
        <nav className="flex flex-wrap gap-2" aria-label="Report types">
          {Object.entries(reports).map(([key, { label }]) => {
            const filters = new URLSearchParams(query);
            filters.set("view", key);
            return <Link key={key} href={`${path}?${filters}`} aria-current={key === view ? "page" : undefined}
              className={`rounded-lg px-3 py-2 text-sm font-medium ${key === view ? "bg-teal-900 text-white" : "border border-slate-200 text-slate-700 hover:bg-slate-50"}`}>{label}</Link>;
          })}
        </nav>
      )}
      {!eventId && <Card>
        <form action={path} className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="view" value={view} />
          <label className="min-w-48 flex-1 space-y-1 text-sm font-medium">
            <span>Auction</span>
            <Select name="auction" defaultValue={auctionId ?? ""}>
              <option value="">All auctions</option>
              {auctions.map((auction) => <option key={auction.id} value={auction.id}>{auction.auctionNumber} · {auction.title}</option>)}
            </Select>
          </label>
          <Button type="submit">Apply filter</Button>
        </form>
      </Card>}
      {entriesOnPage.length ? (
        <Card className="overflow-x-auto p-0">
          <Table>
            <caption className="sr-only">{report.label}</caption>
            <TableHeader><TableRow>{report.columns.map((label) => <TableHead scope="col" key={label}>{label}</TableHead>)}</TableRow></TableHeader>
            <TableBody>
              {entriesOnPage.map((row, index) => (
                <TableRow key={index}>{row.map((value, column) => <TableCell key={report.columns[column]}>{value || "—"}</TableCell>)}</TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      ) : <EmptyState title="No matching records" description={eventId ? "This event has no records for the selected report." : "Select another auction or report type."} />}
      <nav className="flex gap-5 text-sm font-medium text-teal-800" aria-label="Report pages">
        {page > 0 && <Link href={pageHref(page - 1)}>Previous page</Link>}
        {entries.length > pageSize && <Link href={pageHref(page + 1)}>Next page</Link>}
      </nav>
    </section>
  );
}
