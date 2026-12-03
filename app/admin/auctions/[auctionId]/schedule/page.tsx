import Link from "next/link";
import { notFound } from "next/navigation";

import { EventScheduleForm } from "@/components/portal/event-schedule-form";
import { Card } from "@/components/ui";
import { DEFAULT_AUCTION_TIME_ZONE, formatAuctionTime, formatAuctionTimeInput, isAuctionTimeZone } from "@/lib/auction-schedule";
import { requirePortalAccess } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { liveAuctionStatuses } from "@/services/auction-live-state";

export default async function EventSchedulePage({ params }: { params: Promise<{ auctionId: string }> }) {
  await requirePortalAccess("admin");
  const { auctionId } = await params;
  const event = await prisma.auction.findUnique({ where: { id: auctionId }, select: {
    status: true, type: true, scheduledStartAt: true, scheduledEndAt: true, timezone: true, updatedAt: true,
    extensionTriggerMinutes: true, extensionDurationMinutes: true, autoExtensionEnabled: true, maximumExtensions: true,
    _count: { select: { bids: true } },
  } });
  if (!event) notFound();
  const zone = isAuctionTimeZone(event.timezone) ? event.timezone : DEFAULT_AUCTION_TIME_ZONE;
  const now = new Date();
  const canEdit = event._count.bids === 0 && (event.status === "DRAFT"
    || (["APPROVED", "PUBLISHED", "UPCOMING"].includes(event.status) && event.scheduledStartAt > now));
  const canExtend = event.type !== "RANK" && liveAuctionStatuses.some((status) => status === event.status) && event.scheduledEndAt > now;
  const duration = event.extensionDurationMinutes || 1;
  const trigger = event.extensionTriggerMinutes || event.extensionDurationMinutes || 3;
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <Card className="space-y-4">
        <h2 className="text-lg font-semibold">Event schedule</h2>
        {canEdit ? <EventScheduleForm auctionId={auctionId} updatedAt={event.updatedAt.toISOString()} settings={{
          start: formatAuctionTimeInput(event.scheduledStartAt, zone), end: formatAuctionTimeInput(event.scheduledEndAt, zone), timezone: zone,
          allowAuto: event.type !== "RANK", enabled: event.autoExtensionEnabled, trigger, duration, limit: event.maximumExtensions,
        }} /> : <dl className="space-y-3 text-sm">
          <div><dt className="text-[var(--color-text-muted)]">Start</dt><dd>{formatAuctionTime(event.scheduledStartAt, zone)}</dd></div>
          <div><dt className="text-[var(--color-text-muted)]">Final close</dt><dd>{formatAuctionTime(event.scheduledEndAt, zone)}</dd></div>
          <div><dt className="text-[var(--color-text-muted)]">Time zone</dt><dd>{zone}</dd></div>
        </dl>}
      </Card>
      <Card className="space-y-3">
        <h2 className="text-lg font-semibold">Extension rules</h2>
        <p className="text-sm text-[var(--color-text-muted)]">{event.autoExtensionEnabled && event.extensionDurationMinutes && event.maximumExtensions !== 0
          ? `An accepted bid in the last ${trigger} min adds ${duration} min to that lot. ${event.maximumExtensions === null ? "No automatic extension limit is set." : `The event allows up to ${event.maximumExtensions} automatic extensions.`}`
          : "Automatic extension is off."}</p>
        {canExtend && <Link className="inline-flex text-sm font-semibold text-[var(--color-brand-text)] hover:underline" href={`/admin/auctions/${auctionId}/live#lot-deadlines`}>Extend selected lots</Link>}
      </Card>
    </div>
  );
}
