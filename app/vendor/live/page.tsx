import Link from "next/link";

import { Badge, Card, EmptyState } from "@/components/ui";
import { formatAuctionTime } from "@/lib/auction-schedule";
import { requirePortalAccess } from "@/lib/auth";
import { listVendorLiveAuctions, LiveAuctionError } from "@/services/live-auctions";

export default async function VendorLivePage() {
  const user = await requirePortalAccess("vendor");
  const auctions = await listVendorLiveAuctions(user).catch((error: unknown) => {
    if (error instanceof LiveAuctionError) return [];
    throw error;
  });

  return (
    <section className="mx-auto max-w-6xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Live auctions</h1>
        <p className="mt-2 text-sm text-slate-600">Join a live auction after participation and any required deposit are approved.</p>
        <Link className="mt-2 inline-flex text-sm font-medium text-[var(--color-brand-text)] hover:underline" href="/vendor/payments">Check or submit your EMD</Link>
      </header>
      {auctions.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {auctions.map((auction) => (
            <Card key={auction.id}>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm text-slate-600">{auction.auctionNumber}</p>
                  <h2 className="mt-1 text-lg font-semibold">{auction.title}</h2>
                </div>
                <Badge variant="success">Live</Badge>
              </div>
              <p className="mt-3 text-sm text-slate-600">Closes {formatAuctionTime(auction.scheduledEndAt, auction.timezone)}</p>
              <Link className="mt-4 inline-flex font-medium text-teal-800 hover:underline" href={`/vendor/live/${auction.id}`}>
                Open bid room
              </Link>
            </Card>
          ))}
        </div>
      ) : <EmptyState title="No live auctions available" description="An approved auction appears here when bidding opens." />}
    </section>
  );
}
