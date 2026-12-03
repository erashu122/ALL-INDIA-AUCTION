import Link from "next/link";

import { Badge, Card, EmptyState } from "@/components/ui";
import { formatAuctionTime } from "@/lib/auction-schedule";
import { requirePortalAccess } from "@/lib/auth";
import { listAdminLiveAuctions } from "@/services/admin-live-auctions";

export default async function AdminLivePage() {
  const user = await requirePortalAccess("admin");
  const { open, upcoming, ended } = await listAdminLiveAuctions(user);
  const sections = [
    { title: "Live now", rows: open, variant: "success" },
    { title: "Upcoming", rows: upcoming, variant: "neutral" },
    { title: "Awaiting results", rows: ended, variant: "warning" },
  ] as const;

  return (
    <section className="mx-auto max-w-7xl space-y-7">
      <header className="rounded-2xl bg-slate-950 p-6 text-white sm:p-8">
        <h1 className="text-3xl font-semibold">Live control</h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-300">Monitor bidding, update lot deadlines and publish bidder announcements.</p>
        <dl className="mt-6 grid grid-cols-3 gap-3">
          {sections.map(({ title, rows }) => (
            <div className="rounded-lg border border-slate-700 bg-slate-900 p-3" key={title}>
              <dt className="text-sm text-slate-300">{title}</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums text-teal-200">{rows.length}</dd>
            </div>
          ))}
        </dl>
      </header>
      {sections.map(({ title, rows, variant }) => (
        <section className="space-y-3" key={title}>
          <h2 className="text-lg font-semibold">{title}</h2>
          {rows.length ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {rows.map((auction) => (
                <Card key={auction.id} className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-sm text-slate-600">{auction.auctionNumber}</p>
                      <h3 className="mt-1 text-lg font-semibold">{auction.title}</h3>
                    </div>
                    <Badge variant={variant}>{auction.type === "FORWARD" ? "Forward" : "Reverse"}</Badge>
                  </div>
                  <p className="text-sm text-slate-600">
                    {auction._count.items} lots · {auction._count.bids} bids · Closes {formatAuctionTime(auction.scheduledEndAt, auction.timezone)}
                  </p>
                  <Link className="inline-flex text-sm font-semibold text-teal-800 hover:underline" href={`/admin/live/${auction.id}`}>Open control room</Link>
                </Card>
              ))}
            </div>
          ) : <EmptyState title="No auctions in this queue" description="Auctions appear here as their schedules progress." />}
        </section>
      ))}
    </section>
  );
}
