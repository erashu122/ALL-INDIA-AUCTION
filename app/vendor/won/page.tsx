import { Badge, Card, EmptyState } from "@/components/ui";
import { formatAuctionTime } from "@/lib/auction-schedule";
import { requirePortalAccess } from "@/lib/auth";
import { listVendorWonLots, LiveAuctionError } from "@/services/live-auctions";

export default async function VendorWonPage() {
  const user = await requirePortalAccess("vendor");
  const results = await listVendorWonLots(user).catch((error: unknown) => {
    if (error instanceof LiveAuctionError) return [];
    throw error;
  });
  return (
    <section className="mx-auto max-w-6xl space-y-5">
      <h1 className="text-2xl font-semibold">Won lots</h1>
      {results.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2">
          {results.map((result) => (
            <Card key={result.id}>
              <Badge variant="success">Awarded</Badge>
              <h2 className="mt-3 text-lg font-semibold">{result.auction.title}</h2>
              {result.auctionItem && <p className="mt-1 text-sm text-slate-600">Lot {result.auctionItem.lotNumber} · {result.auctionItem.name}</p>}
              {result.winningBid?.amount && <p className="mt-2 font-semibold">{result.auction.currency} {result.winningBid.amount.toFixed(2)}</p>}
              {result.declaredAt && <p className="mt-1 text-sm text-slate-600">Declared {formatAuctionTime(result.declaredAt, result.auction.timezone)}</p>}
            </Card>
          ))}
        </div>
      ) : <EmptyState title="No awards yet" description="Lots you win appear here after the auction team declares results." />}
    </section>
  );
}
