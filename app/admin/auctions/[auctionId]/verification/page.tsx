import Link from "next/link";
import { notFound } from "next/navigation";

import { ReviewVerificationDocument } from "@/components/portal/vendor-verification-forms";
import { Badge, Card } from "@/components/ui";
import { requirePortalAccess } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { reportPageIndex } from "@/services/admin-reports";
import { liveAuctionStatuses } from "@/services/auction-live-state";
import { listVendorVerifications } from "@/services/vendor-verification";

export default async function EventVendorVerificationPage({ params, searchParams }: {
  params: Promise<{ auctionId: string }>;
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  const actor = await requirePortalAccess("admin");
  const [{ auctionId }, query] = await Promise.all([params, searchParams]);
  const event = await prisma.auction.findUnique({
    where: { id: auctionId }, select: { vendorDocumentRequired: true, status: true, scheduledEndAt: true },
  });
  if (!event) notFound();
  const page = reportPageIndex(query.page);
  const pending = query.status !== "all";
  const records = event.vendorDocumentRequired ? await listVendorVerifications(actor, auctionId, page, pending) : [];
  const open = event.scheduledEndAt > new Date() && liveAuctionStatuses.some((status) => status === event.status);
  const root = `/admin/auctions/${auctionId}/verification`;
  const pageLink = (index: number) => `${root}?status=${pending ? "pending" : "all"}&page=${index + 1}`;
  return (
    <Card className="space-y-4">
      <h2 className="text-lg font-semibold">Vendor document verification</h2>
      {!event.vendorDocumentRequired ? <p className="text-sm">This event does not require vendor documents.</p> : <>
        <p className="text-sm text-[var(--color-text-muted)]">A vendor needs an approved document before bidding. Review each submission separately from its EMD.</p>
        <nav aria-label="Document status" className="flex flex-wrap gap-4 text-sm text-[var(--color-brand-text)]">
          <Link href={root} aria-current={pending ? "page" : undefined}>Awaiting review</Link>
          <Link href={`${root}?status=all`} aria-current={!pending ? "page" : undefined}>All vendors</Link>
        </nav>
        {records.length === 0 && <p className="text-sm">No vendor records in this view.</p>}
        {records.slice(0, 25).map((record) => {
          const document = record.verificationDocument;
          const status = document?.verifiedAt ? "Approved" : document?.rejectionReason ? "Returned" : document ? "Awaiting review" : "Awaiting upload";
          const revision = document?.updatedAt.toISOString();
          return <article key={record.id} className="grid gap-3 border-t border-[var(--color-border)] pt-3 md:grid-cols-2">
            <div className="space-y-2">
              <h3 className="font-medium">{record.vendorOrganization.displayName ?? record.vendorOrganization.legalName}</h3>
              <Badge variant={document?.verifiedAt ? "success" : "neutral"}>{status}</Badge>
              {document && revision && <a className="block break-all text-sm text-[var(--color-brand-text)] hover:underline"
                href={`/api/auctions/${auctionId}/verification/${record.id}?revision=${encodeURIComponent(revision)}`}>{document.fileName}</a>}
              {document?.rejectionReason && <p className="text-sm">{document.rejectionReason}</p>}
            </div>
            {open && record.status === "APPROVED" && revision && status === "Awaiting review" && (
              <ReviewVerificationDocument auctionId={auctionId} participationId={record.id} updatedAt={revision} />
            )}
          </article>;
        })}
        <nav aria-label="Verification pages" className="flex gap-4 text-sm text-[var(--color-brand-text)]">
          {page > 0 && <Link href={pageLink(page - 1)}>Previous page</Link>}
          {records.length > 25 && <Link href={pageLink(page + 1)}>Next page</Link>}
        </nav>
      </>}
    </Card>
  );
}
