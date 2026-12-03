import Link from "next/link";

import { EmdAction } from "@/components/portal/emd-actions";
import { Badge, Card, EmptyState } from "@/components/ui";
import { formatAuctionTime } from "@/lib/auction-schedule";
import type { listEmdRecords } from "@/services/emd";

type Records = Awaited<ReturnType<typeof listEmdRecords>>["records"];
const statusLabels = {
  NOT_REQUIRED: "Not required", PENDING: "Awaiting vendor", SUBMITTED: "Awaiting review",
  VERIFIED: "Verified", REJECTED: "Rejected", REFUNDED: "Refund recorded",
};

export function EmdRecordList({ records, admin }: { records: Records; admin: boolean }) {
  if (!records.length) return <EmptyState title="No EMD records" description="Records appear here after participation is approved for an auction that requires a deposit." />;

  return (
    <div className="space-y-4">
      {records.map((record) => {
        const status = record.status;
        const refund = record.paymentRecords[0];
        const open = ["PUBLISHED", "UPCOMING", "LIVE", "EXTENDED"].includes(record.auction.status)
          && record.auction.scheduledEndAt > new Date() && record.participation?.status === "APPROVED";
        return (
          <Card key={record.id} className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm text-slate-600">{record.auction.auctionNumber}</p>
                <h2 className="mt-1 text-lg font-semibold">
                  {admin ? <Link className="hover:underline" href={`/admin/auctions/${record.auction.id}`}>{record.auction.title}</Link>
                    : open ? <Link className="hover:underline" href={`/vendor/auctions/${record.auction.id}`}>{record.auction.title}</Link> : record.auction.title}
                </h2>
                {admin && <p className="mt-1 text-sm text-slate-600">{record.vendorOrganization.displayName ?? record.vendorOrganization.legalName}</p>}
              </div>
              <div className="text-right">
                <Badge variant={status === "VERIFIED" || status === "REFUNDED" ? "success" : "warning"}>{statusLabels[status]}</Badge>
                <p className="mt-2 font-semibold">{record.amount ? `${record.currency ?? record.auction.currency} ${record.amount.toFixed(2)}` : "Amount pending"}</p>
              </div>
            </div>
            <dl className="grid gap-x-6 gap-y-2 border-t border-slate-200 pt-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
              {record.paymentReference && <div><dt className="text-slate-600">Transfer reference</dt><dd className="break-words font-medium">{record.paymentReference}</dd></div>}
              {record.submittedAt && <div><dt className="text-slate-600">Submitted</dt><dd>{formatAuctionTime(record.submittedAt, record.auction.timezone)}</dd></div>}
              {record.verifiedAt && <div><dt className="text-slate-600">Verified</dt><dd>{formatAuctionTime(record.verifiedAt, record.auction.timezone)}</dd></div>}
              {admin && record.reviewedBy && <div><dt className="text-slate-600">Last reviewed by</dt><dd>{record.reviewedBy.name}</dd></div>}
              {refund && <div><dt className="text-slate-600">Refund reference</dt><dd>{refund.referenceIdentifier} · {formatAuctionTime(refund.recordedAt, record.auction.timezone)}</dd></div>}
              {record.rejectionReason && <div><dt className="text-slate-600">Rejection reason</dt><dd>{record.rejectionReason}</dd></div>}
            </dl>
            {admin && open && status === "SUBMITTED" && (
              <div className="grid items-end gap-4 sm:grid-cols-[auto_1fr]">
                <EmdAction id={record.id} command="verify" />
                <EmdAction id={record.id} command="reject" />
              </div>
            )}
            {admin && record.canRefund && <EmdAction id={record.id} command="refund" />}
            {!admin && record.canSubmit && (
              <div className="space-y-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-4">
                <h3 className="font-semibold">How to submit your EMD</h3>
                {record.paymentInstructions ? (
                  <p className="whitespace-pre-wrap break-words text-sm">{record.paymentInstructions}</p>
                ) : <p className="text-sm">Ask the event organizer for the approved payment details before transferring the deposit.</p>}
                <p className="text-sm text-[var(--color-text-muted)]">After completing the transfer, enter the UTR or transaction reference below. The organizer will verify it before your bidding access opens.</p>
                <EmdAction id={record.id} command="submit" />
              </div>
            )}
            {record.submissionUnavailable && <p className="text-sm text-[var(--color-text-muted)]">{record.submissionUnavailable}</p>}
            {!admin && status === "SUBMITTED" && <p className="text-sm text-[var(--color-text-muted)]">Your reference is with the organizer for verification.</p>}
          </Card>
        );
      })}
    </div>
  );
}
