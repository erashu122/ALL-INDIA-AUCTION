import { formatAuctionTime } from "@/lib/auction-schedule";
import Link from "next/link";

import { Badge, Card, EmptyState } from "@/components/ui";
import { requirePortalAccess } from "@/lib/auth";
import { getVendorDiscoverableAuctions, VendorParticipationError } from "@/services/vendor-participation";

export default async function VendorAuctionsPage() {
  const vendor = await requirePortalAccess("vendor");
  const auctions = await getVendorDiscoverableAuctions(vendor).catch((error: unknown) => {
    if (error instanceof VendorParticipationError) return [];
    throw error;
  });

  return (
    <section className="mx-auto max-w-6xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Available auctions</h1>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">Your assigned events and auctions accepting participation requests.</p>
      </header>
      {auctions.length ? <div className="grid gap-4 md:grid-cols-2">{auctions.map((auction) => {
        const participation = auction.participations[0];
        const assigned = participation?.status === "APPROVED";
        const emdStatus = participation?.emdRecords[0]?.status ?? "PENDING";
        return (
          <Card key={auction.id} className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-[var(--color-text-muted)]">{auction.auctionNumber}</p>
                <h2 className="mt-1 text-lg font-semibold"><Link className="hover:underline" href={`/vendor/auctions/${auction.id}`}>{auction.title}</Link></h2>
              </div>
              <Badge variant={assigned ? "success" : "neutral"}>{assigned ? "Assigned" : auction.type}</Badge>
            </div>
            <p className="text-sm text-[var(--color-text-muted)]">Starts {formatAuctionTime(auction.scheduledStartAt, auction.timezone)}</p>
            <p className="text-sm">{auction.emdRequired ? `EMD ${auction.currency} ${auction.emdAmount?.toFixed(2) ?? "pending"}` : "No EMD required"}</p>
            {assigned && auction.emdRequired && <Link className="inline-flex text-sm font-medium text-[var(--color-brand-text)] hover:underline" href={`/vendor/payments?auction=${auction.id}`}>
              {emdStatus === "PENDING" ? "Submit EMD deposit" : emdStatus === "REJECTED" ? "Review and resubmit EMD" : "View EMD status"}
            </Link>}
            {assigned && auction.vendorDocumentRequired && <Link className="block text-sm font-medium text-[var(--color-brand-text)] hover:underline" href={`/vendor/auctions/${auction.id}#vendor-verification`}>
              {participation.verificationDocument?.verifiedAt ? "Verified vendor document" : "Submit or track vendor verification"}
            </Link>}
          </Card>
        );
      })}</div> : <EmptyState description="Published auctions appear here when your organization is assigned a lot or participation is open." title="No available auctions" />}
    </section>
  );
}
