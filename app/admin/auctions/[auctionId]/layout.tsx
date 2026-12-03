import Link from "next/link";
import { notFound } from "next/navigation";

import { EventWorkspaceNav } from "@/components/portal/event-workspace-nav";
import { Badge } from "@/components/ui";
import { requirePortalAccess } from "@/lib/auth";
import { formatAuctionTime } from "@/lib/auction-schedule";
import { prisma } from "@/lib/prisma";
import { liveAuctionStatuses } from "@/services/auction-live-state";

export default async function EventWorkspaceLayout({ children, params }: { children: React.ReactNode; params: Promise<{ auctionId: string }> }) {
  await requirePortalAccess("admin");
  const { auctionId } = await params;
  const event = await prisma.auction.findUnique({
    where: { id: auctionId },
    select: { title: true, auctionNumber: true, type: true, status: true, timezone: true, scheduledStartAt: true, scheduledEndAt: true, vendorDocumentRequired: true },
  });
  if (!event) notFound();
  const base = `/admin/auctions/${auctionId}`;
  const canMonitor = event.type !== "RANK" && [...liveAuctionStatuses, "CLOSED", "RESULT_DECLARED", "COMPLETED"].includes(event.status);
  const navigation = [
    [base, "Overview & approval"],
    ...(event.status === "DRAFT" ? [[`${base}/edit`, "Event setup"]] : []),
    [`${base}/sub-events`, "Sub-events"],
    [`${base}/deposits`, "EMD & taxes"],
    [`${base}/schedule`, "Schedule & extension"],
    [`${base}/bid-permissions`, "Bid permissions"],
    ...(event.vendorDocumentRequired ? [[`${base}/verification`, "Vendor verification"]] : []),
    [`${base}/files`, "Documents & images"],
    ...(canMonitor ? [[`${base}/live#announcement`, "Live control & flash message"]] : []),
    [`${base}/reports`, "Event reports"],
  ];
  return (
    <section className="mx-auto max-w-7xl space-y-5">
      <header className="overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)]">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--color-border)] p-4 sm:p-6">
          <div>
            <Link href="/admin/auctions" className="text-sm font-semibold text-[var(--color-brand-text)] hover:underline">← All events</Link>
            <p className="mt-3 font-mono text-xs text-[var(--color-text-muted)]">{event.auctionNumber}</p>
            <h1 className="mt-1 text-xl font-semibold sm:text-2xl">{event.title}</h1>
            <p className="mt-2 text-sm text-[var(--color-text-muted)]">{formatAuctionTime(event.scheduledStartAt, event.timezone)} to {formatAuctionTime(event.scheduledEndAt, event.timezone)}</p>
          </div>
          <div className="flex flex-wrap gap-2"><Badge>{event.type}</Badge><Badge variant="primary">{event.status.replaceAll("_", " ")}</Badge></div>
        </div>
        <EventWorkspaceNav links={navigation} />
      </header>
      {children}
    </section>
  );
}
