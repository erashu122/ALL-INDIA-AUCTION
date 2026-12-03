import Link from "next/link";

import { EmdRecordList } from "@/components/portal/emd-record-list";
import { Button, Card, Select } from "@/components/ui";
import { requirePortalAccess } from "@/lib/auth";
import { listEmdRecords, parseEmdStatus } from "@/services/emd";
import { listReportAuctions, parseReportAuction, reportPageIndex } from "@/services/admin-reports";

export default async function AdminPaymentsPage({ searchParams }: {
  searchParams: Promise<{ auction?: string; status?: string; page?: string }>;
}) {
  const user = await requirePortalAccess("admin");
  const { auction: rawAuction, status: rawStatus, page } = await searchParams;
  const auction = parseReportAuction(rawAuction);
  const status = parseEmdStatus(rawStatus);
  const pageIndex = reportPageIndex(page);
  const [auctions, { counts, records }] = await Promise.all([
    listReportAuctions(user),
    listEmdRecords(user, { auctionId: auction || undefined, status, offset: pageIndex * 50 }),
  ]);
  const filters = new URLSearchParams();
  if (auction) filters.set("auction", auction);
  if (status) filters.set("status", status);
  const pageHref = (index: number) => {
    const params = new URLSearchParams(filters);
    params.set("page", String(index + 1));
    return `/admin/payments?${params}`;
  };

  return (
    <section className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Payments / EMD</h1>
          <p className="mt-2 text-sm text-slate-600">Verify submitted references against bank records and record refunds after the transfer has been completed.</p>
        </div>
        <Link className="text-sm font-semibold text-teal-800 hover:underline" href={`/admin/reports?view=emd${auction ? "&auction=" + auction : ""}`}>Open EMD register</Link>
      </header>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          ["PENDING", "Awaiting vendor"], ["SUBMITTED", "Awaiting review"], ["VERIFIED", "Verified"],
          ["REJECTED", "Rejected"], ["REFUNDED", "Refund recorded"],
        ].map(([key, label]) => (
          <Card key={key}><p className="text-sm text-slate-600">{label}</p><p className="mt-2 text-2xl font-semibold">{counts[key] ?? 0}</p></Card>
        ))}
      </div>
      <Card>
        <form className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <label className="space-y-1 text-sm font-medium"><span>Auction</span>
            <Select name="auction" defaultValue={auction ?? ""}>
              <option value="">All auctions</option>
              {auctions.map(({ id, auctionNumber, title }) => <option key={id} value={id}>{auctionNumber} · {title}</option>)}
            </Select>
          </label>
          <label className="space-y-1 text-sm font-medium"><span>EMD status</span>
            <Select name="status" defaultValue={status ?? ""}>
              <option value="">All statuses</option>
              <option value="PENDING">Awaiting vendor</option><option value="SUBMITTED">Awaiting review</option>
              <option value="VERIFIED">Verified</option><option value="REJECTED">Rejected</option><option value="REFUNDED">Refund recorded</option>
            </Select>
          </label>
          <Button type="submit">Apply filters</Button>
        </form>
      </Card>
      <EmdRecordList admin records={records.slice(0, 50)} />
      <nav aria-label="EMD pages" className="flex gap-5 text-sm font-medium text-teal-800">
        {pageIndex > 0 && <Link href={pageHref(pageIndex - 1)}>Previous page</Link>}
        {records.length > 50 && <Link href={pageHref(pageIndex + 1)}>Next page</Link>}
      </nav>
    </section>
  );
}
