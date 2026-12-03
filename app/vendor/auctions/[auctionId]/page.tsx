import Link from "next/link";
import { formatAuctionTime } from "@/lib/auction-schedule";
import { notFound } from "next/navigation";

import { VendorParticipationAction } from "@/components/portal";
import { SubmitVerificationDocument } from "@/components/portal/vendor-verification-forms";
import { Badge, Card } from "@/components/ui";
import { requirePortalAccess } from "@/lib/auth";
import { getVendorAuctionView } from "@/services/vendor-participation";
import { getVendorVerification } from "@/services/vendor-verification";

export default async function VendorAuctionDetailsPage({ params }: { params: Promise<{ auctionId: string }> }) {
  const { auctionId } = await params;
  const actor = await requirePortalAccess("vendor");
  const view = await getVendorAuctionView(actor, auctionId);
  if (!view) notFound();
  const { auction, eligibility } = view;
  const now = new Date();
  const canOpenBidRoom = eligibility.eligible && auction.type !== "RANK"
    && auction.scheduledStartAt <= now && auction.scheduledEndAt > now;
  const verification = auction.vendorDocumentRequired && eligibility.participation?.status === "APPROVED"
    ? await getVendorVerification(actor, auctionId) : null;
  const document = verification?.verificationDocument;
  return (
    <section className="mx-auto max-w-5xl space-y-6">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div><p className="text-sm text-[var(--color-text-muted)]">{auction.auctionNumber}</p><h1 className="mt-1 text-2xl font-semibold">{auction.title}</h1></div>
          <Badge variant="success">{auction.type}</Badge>
        </div>
        {auction.description && <p className="mt-4 text-sm text-[var(--color-text-muted)]">{auction.description}</p>}
        <VendorParticipationAction allowed={eligibility.allowed} auctionId={auction.id} reason={eligibility.reason} />
        {canOpenBidRoom && <Link className="mt-4 inline-flex text-sm font-medium text-[var(--color-brand-text)] hover:underline" href={`/vendor/live/${auction.id}`}>Open bid room</Link>}
      </Card>
      {verification && <Card id="vendor-verification">
        <h2 className="text-lg font-semibold">Vendor document verification</h2>
        <p className="mt-2 text-sm">{document?.verifiedAt ? "Approved" : document?.rejectionReason ? "Returned for correction" : document ? "Awaiting admin review" : "Submit your document before bidding."}</p>
        {document && <a className="mt-2 block break-all text-sm text-[var(--color-brand-text)] hover:underline"
          href={`/api/auctions/${auctionId}/verification/${verification.id}?revision=${encodeURIComponent(document.updatedAt.toISOString())}`}>{document.fileName}</a>}
        {document?.rejectionReason && <p className="mt-2 text-sm">{document.rejectionReason}</p>}
        {auction.scheduledEndAt > now && verification.auction.items.length > 0 && (!document || document.rejectionReason) && <SubmitVerificationDocument auctionId={auctionId} />}
      </Card>}
      <Card>
        <h2 className="text-lg font-semibold">Participation</h2>
        <p className="mt-3 text-sm">{auction.emdRequired ? `EMD required: ${auction.emdAmount?.toFixed(2) ?? "Amount pending"} ${auction.emdCurrency ?? auction.currency}.` : "No EMD is required."}</p>
        {auction.emdRequired && eligibility.participation?.status === "APPROVED" && <Link className="mt-2 inline-flex text-sm font-medium text-[var(--color-brand-text)] hover:underline" href={`/vendor/payments?auction=${auction.id}`}>Manage EMD deposit</Link>}
        <p className="mt-2 text-sm text-[var(--color-text-muted)]">Scheduled {formatAuctionTime(auction.scheduledStartAt, auction.timezone)} to {formatAuctionTime(auction.scheduledEndAt, auction.timezone)}</p>
      </Card>
      <Card>
        <h2 className="text-lg font-semibold">Lots</h2>
        <div className="mt-4 space-y-3">
          {auction.items.map((item) => <div className="border-t border-[var(--color-border)] pt-3" key={item.id}><p className="font-medium">{item.lotNumber}. {item.name}</p><p className="mt-1 text-sm text-[var(--color-text-muted)]">{item.quantity.toString()} {item.unit}</p></div>)}
          {!auction.items.length && <p className="text-sm text-[var(--color-text-muted)]">No lots are available to your organization.</p>}
        </div>
      </Card>
      {Boolean(auction.documents.length || auction.media.length) && <Card>
        <h2 className="text-lg font-semibold">Public files</h2>
        <div className="mt-3 space-y-2">
          {auction.documents.map((file) => <a className="block text-sm text-[var(--color-brand-text)] hover:underline" href={`/api/auctions/${auction.id}/files/document/${file.id}`} key={file.id}>{file.fileName ?? file.name}</a>)}
          {auction.media.map((file) => <a className="block text-sm text-[var(--color-brand-text)] hover:underline" href={`/api/auctions/${auction.id}/files/media/${file.id}`} key={file.id}>{file.fileName ?? file.type}</a>)}
        </div>
      </Card>}
    </section>
  );
}
