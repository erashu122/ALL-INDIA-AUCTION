import Link from "next/link";
import { notFound } from "next/navigation";

import { AdminAuctionControls } from "@/components/portal/admin-auction-controls";
import { Badge, Card, EmptyState, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { formatAuctionTime } from "@/lib/auction-schedule";
import { requirePortalAccess } from "@/lib/auth";
import { getAdminLiveAuction } from "@/services/admin-live-auctions";

const eventLabels: Record<string, string> = {
  LIVE_NOTICE_POSTED: "Announcement posted",
  LIVE_NOTICE_CLEARED: "Announcement cleared",
  LIVE_AUCTION_EXTENDED: "Automatic lot extension",
  LIVE_LOTS_EXTENDED: "Manual lot extension",
};

export default async function AdminLiveAuctionPage({ params }: { params: Promise<{ auctionId: string }> }) {
  const user = await requirePortalAccess("admin");
  const { auctionId } = await params;
  const auction = await getAdminLiveAuction(user, auctionId);
  if (!auction) notFound();
  const now = new Date();
  const finished = ["CLOSED", "RESULT_DECLARED", "COMPLETED"].includes(auction.status) || auction.scheduledEndAt <= now;

  return (
    <section className="mx-auto max-w-7xl space-y-6">
      <nav className="flex flex-wrap gap-4 text-sm font-medium text-teal-800" aria-label="Auction operations">
        <Link className="hover:underline" href="/admin/live">Live control</Link>
        <Link className="hover:underline" href={`/admin/auctions/${auctionId}`}>Auction details and results</Link>
        <Link className="hover:underline" href={`/admin/auctions/${auctionId}/schedule`}>Schedule & extension</Link>
        <Link className="hover:underline" href={`/admin/auctions/${auctionId}/reports?view=bids`}>Event bid history</Link>
        <Link className="hover:underline" href={`/admin/auctions/${auctionId}/reports?view=standings`}>Lot standings</Link>
      </nav>
      <header className="rounded-2xl bg-slate-950 p-6 text-white sm:p-8">
        <p className="text-sm text-teal-200">{auction.auctionNumber}</p>
        <h1 className="mt-2 text-3xl font-semibold">{auction.title}</h1>
        <p className="mt-2 text-sm text-slate-300">
          {finished ? "Bidding ended" : auction.scheduledStartAt > now ? "Bidding scheduled" : "Bidding open"}
          {" · "}{auction.type === "FORWARD" ? "Forward auction" : "Reverse auction"}
        </p>
        <dl className="mt-6 grid gap-4 sm:grid-cols-3">
          {[
            ["Final close", formatAuctionTime(auction.scheduledEndAt, auction.timezone)],
            ["Eligible vendors", String(auction._count.participations)],
            ["Recorded bids", String(auction._count.bids)],
          ].map(([label, value]) => (
            <div className="rounded-xl border border-slate-700 bg-slate-900 p-4" key={label}>
              <dt className="text-sm text-slate-300">{label}</dt><dd className="mt-1 font-semibold text-teal-200">{value}</dd>
            </div>
          ))}
        </dl>
      </header>
      <AdminAuctionControls auctionId={auctionId} timezone={auction.timezone} finished={finished} notice={auction.notice} lots={auction.items.map((lot) => ({
        id: lot.id, lotNumber: lot.lotNumber, name: lot.name, endsAt: formatAuctionTime(lot.endsAt, auction.timezone),
        closed: finished || lot.endsAt <= now, bidCount: lot._count.bids,
      }))} />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card className="min-w-0 space-y-3 overflow-x-auto">
          <h2 className="text-lg font-semibold">Recent bids</h2>
          {auction.bids.length ? (
            <Table>
              <TableHeader><TableRow>{["Sequence", "Lot", "Vendor", "Amount", "Time"].map((name) => <TableHead key={name} scope="col">{name}</TableHead>)}</TableRow></TableHeader>
              <TableBody>{auction.bids.map((bid) => (
                <TableRow key={bid.id}>
                  <TableCell>{bid.sequenceNumber}</TableCell><TableCell>{bid.auctionItem?.lotNumber ?? "—"}</TableCell>
                  <TableCell>{bid.vendorOrganization.displayName ?? bid.vendorOrganization.legalName}</TableCell>
                  <TableCell>{bid.amount ? `${auction.currency} ${bid.amount.toFixed(2)}` : "—"}</TableCell>
                  <TableCell>{formatAuctionTime(bid.submittedAt, auction.timezone)}</TableCell>
                </TableRow>
              ))}</TableBody>
            </Table>
          ) : <EmptyState title="No bids recorded" description="Accepted bids will appear here as vendors submit them." />}
        </Card>
        <Card className="space-y-3">
          <h2 className="text-lg font-semibold">Control activity</h2>
          {auction.events.length ? <ul className="divide-y divide-slate-200">{auction.events.map((event) => {
            const details = event.newValue;
            const reason = details && typeof details === "object" && "reason" in details && typeof details.reason === "string" ? details.reason : "";
            const minutes = details && typeof details === "object" && "minutes" in details && typeof details.minutes === "number" ? details.minutes : null;
            return (
              <li key={event.id} className="space-y-1 py-3">
                <Badge variant="neutral">{eventLabels[event.action]}</Badge>
                {(minutes !== null || reason) && <p className="text-sm">{minutes !== null ? `+${minutes} min · ` : ""}{reason}</p>}
                <p className="text-sm text-slate-600">{event.actor?.name ?? "System"} · {formatAuctionTime(event.createdAt, auction.timezone)}</p>
              </li>
            );
          })}</ul> : <p className="text-sm text-slate-600">Extensions and announcements will appear here.</p>}
        </Card>
      </div>
    </section>
  );
}
