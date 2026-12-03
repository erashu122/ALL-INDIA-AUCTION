import Link from "next/link";
import { notFound } from "next/navigation";

import { AuctionDraftDetail } from "@/components/portal";
import { DeclareAuctionResults } from "@/components/portal/declare-auction-results";
import { Card } from "@/components/ui";
import { requirePortalAccess } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getAuthorizedAuctionDraft } from "@/services/auction-drafts";
import { getAuctionDecision } from "@/services/auction-review";

export default async function AdminAuctionDetailsPage({
  params,
}: {
  params: Promise<{ auctionId: string }>;
}) {
  const user = await requirePortalAccess("admin");
  const { auctionId } = await params;
  const auction = await getAuthorizedAuctionDraft(user, auctionId);
  if (!auction) notFound();
  const canDeclare = auction.type !== "RANK" && auction.scheduledEndAt <= new Date()
    && ["PUBLISHED", "UPCOMING", "LIVE", "EXTENDED", "CLOSED"].includes(auction.status);
  const [decision, results] = await Promise.all([
    getAuctionDecision(user, auctionId),
    prisma.auctionResult.findMany({
      where: { auctionId, status: { in: ["DECLARED", "APPROVED"] } },
      orderBy: { auctionItem: { lotNumber: "asc" } },
      select: {
        id: true,
        auctionItem: { select: { lotNumber: true, name: true } },
        winningVendor: { select: { displayName: true, legalName: true } },
        winningBid: { select: { amount: true } },
      },
    }),
  ]);
  return (
    <div className="space-y-6">
      {auction.status === "APPROVED" && auction.type !== "RANK" && (
        <Card className="mx-auto max-w-5xl space-y-2">
          <h2 className="font-semibold">{auction.gmbApprovalRequired ? "Approved event" : "Event ready to publish"}</h2>
          <p className="text-sm text-[var(--color-text-muted)]">{auction.participationType === "RESTRICTED" ? "Grant bid access to the selected vendors, then publish the event." : "Publish the event when ready. You can grant bid access to vendors here."}</p>
          <Link className="inline-block text-sm font-medium text-[var(--color-brand-text)] hover:underline" href={`/admin/auctions/${auctionId}/bid-permissions`}>Manage vendor permissions</Link>
        </Card>
      )}
      <AuctionDraftDetail auction={auction} history={decision?.history} portal="admin" rejectionReason={decision?.rejectionReason} />
      {(canDeclare || results.length > 0) && (
        <section className="mx-auto max-w-5xl">
          <Card className="space-y-4">
            <h2 className="text-lg font-semibold">Auction results</h2>
            {canDeclare && (
              <>
                <p className="text-sm text-slate-600">Bidding has ended. Declare the best eligible bid for each lot.</p>
                <DeclareAuctionResults auctionId={auctionId} />
              </>
            )}
            {results.length > 0 && (
              <ul className="divide-y divide-slate-200">
                {results.map((result) => (
                  <li key={result.id} className="grid gap-1 py-3 text-sm sm:grid-cols-3">
                    <span className="font-medium">{result.auctionItem ? `${result.auctionItem.lotNumber}. ${result.auctionItem.name}` : auction.title}</span>
                    <span>{result.winningVendor?.displayName ?? result.winningVendor?.legalName ?? "No winning bid"}</span>
                    <span>{result.winningBid?.amount ? `${auction.currency} ${result.winningBid.amount.toFixed(2)}` : "—"}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </section>
      )}
    </div>
  );
}
