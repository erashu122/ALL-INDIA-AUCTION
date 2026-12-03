import { Badge, Card, EmptyState } from "@/components/ui";
import { formatAuctionTime } from "@/lib/auction-schedule";
import { requirePortalAccess } from "@/lib/auth";
import { listVendorBidHistory, LiveAuctionError } from "@/services/live-auctions";

export default async function VendorBidsPage() {
  const user = await requirePortalAccess("vendor");
  const bids = await listVendorBidHistory(user).catch((error: unknown) => {
    if (error instanceof LiveAuctionError) return [];
    throw error;
  });
  return (
    <section className="mx-auto max-w-6xl space-y-5">
      <h1 className="text-2xl font-semibold">My bids</h1>
      {bids.length > 0 ? (
        <Card>
          <ul className="divide-y divide-slate-200">
            {bids.map((bid) => (
              <li key={bid.id} className="grid gap-3 py-4 first:pt-0 last:pb-0 sm:grid-cols-[1fr_auto]">
                <div>
                  <p className="font-medium">{bid.auction.title}</p>
                  {bid.auctionItem && <p className="text-sm text-slate-600">Lot {bid.auctionItem.lotNumber} · {bid.auctionItem.name}</p>}
                  <p className="mt-1 break-all text-sm text-slate-600">Ref. {bid.bidReference}</p>
                  {bid.isProxy && <p className="mt-1 text-sm font-medium text-teal-800">Proxy bid</p>}
                </div>
                <div className="sm:text-right">
                  <Badge variant={bid.status === "ACCEPTED" ? "success" : "neutral"}>{bid.status.toLowerCase()}</Badge>
                  {bid.amount && <p className="mt-1 font-semibold">{bid.auction.currency} {bid.amount.toFixed(2)}</p>}
                  <p className="text-sm text-slate-600">{formatAuctionTime(bid.submittedAt, bid.auction.timezone)}</p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      ) : <EmptyState title="No bids yet" description="Your bid receipts will appear here." />}
    </section>
  );
}
