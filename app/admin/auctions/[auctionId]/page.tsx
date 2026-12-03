import Link from "next/link";
import { notFound } from "next/navigation";

import { AuctionDraftDetail } from "@/components/portal";
import { DeclareAuctionResults } from "@/components/portal/declare-auction-results";
import { EmdInstructionsForm } from "@/components/portal/emd-instructions-form";
import { Card } from "@/components/ui";
import { requirePortalAccess } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getAuthorizedAuctionDraft } from "@/services/auction-drafts";
import { getAuctionDecision } from "@/services/auction-review";
import { listAuctionFiles } from "@/services/auction-files";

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
  const [decision, files, results] = await Promise.all([
    getAuctionDecision(user, auctionId),
    listAuctionFiles(user, auctionId),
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
      <nav className="mx-auto flex max-w-5xl flex-wrap gap-4 text-sm font-medium text-teal-800" aria-label="Auction operations">
        <Link className="hover:underline" href={`/admin/auctions/${auctionId}/sub-events`}>{auction.status === "DRAFT" ? "Add or edit sub-events" : "View sub-events"}</Link>
        {auction.type !== "RANK" && ["PUBLISHED", "UPCOMING", "LIVE", "EXTENDED", "CLOSED", "RESULT_DECLARED", "COMPLETED"].includes(auction.status) && (
          <Link className="hover:underline" href={`/admin/live/${auctionId}`}>Live control room</Link>
        )}
        <Link className="hover:underline" href={`/admin/bids?auction=${auctionId}`}>Bid history</Link>
        <Link className="hover:underline" href={`/admin/auctions/${auctionId}/bid-permissions`}>Bid permissions</Link>
        <Link className="hover:underline" href={`/admin/reports?auction=${auctionId}`}>Auction reports</Link>
        <Link className="hover:underline" href={`/admin/payments?auction=${auctionId}`}>EMD records</Link>
      </nav>
      {auction.status === "APPROVED" && auction.type !== "RANK" && (
        <Card className="mx-auto max-w-5xl space-y-2">
          <h2 className="font-semibold">Approved event</h2>
          <p className="text-sm text-[var(--color-text-muted)]">{auction.participationType === "RESTRICTED" ? "Grant bid access to the selected vendors, then publish the event." : "Publish the event when ready. You can grant bid access to vendors here."}</p>
          <Link className="inline-block text-sm font-medium text-[var(--color-brand-text)] hover:underline" href={`/admin/auctions/${auctionId}/bid-permissions`}>Manage vendor permissions</Link>
        </Card>
      )}
      {auction.emdRequired && auction.type !== "RANK" && auction.scheduledEndAt > new Date()
        && ["DRAFT", "SUBMITTED", "UNDER_REVIEW", "APPROVED", "PUBLISHED", "UPCOMING", "LIVE", "EXTENDED"].includes(auction.status)
        && <EmdInstructionsForm auctionId={auctionId} instructions={auction.securityDepositRequirement} />}
      <AuctionDraftDetail auction={auction} files={files} history={decision?.history} portal="admin" rejectionReason={decision?.rejectionReason} />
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
