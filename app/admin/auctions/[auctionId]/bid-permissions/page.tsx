import Link from "next/link";
import { notFound } from "next/navigation";

import { EventBidPermissionForm } from "@/components/portal/event-bid-permission-form";
import { Alert, Card } from "@/components/ui";
import { formatAuctionTime } from "@/lib/auction-schedule";
import { requirePortalAccess } from "@/lib/auth";
import { getEventBidPermissions } from "@/services/event-bid-permissions";

export default async function EventBidPermissionsPage({ params }: { params: Promise<{ auctionId: string }> }) {
  const actor = await requirePortalAccess("admin");
  const { auctionId } = await params;
  const event = await getEventBidPermissions(actor, auctionId);
  if (!event) notFound();
  const vendorNames = new Map(event.vendors.map((vendor) => [vendor.id, vendor.displayName || vendor.legalName]));

  return (
    <section className="mx-auto max-w-7xl space-y-5">
      <nav className="flex flex-wrap gap-4 text-sm font-medium text-[var(--color-brand-text)]" aria-label="Auction operations">
        <Link className="hover:underline" href={`/admin/auctions/${auctionId}`}>Event details</Link>
        <Link className="hover:underline" href={`/admin/payments?auction=${auctionId}`}>EMD records</Link>
        <Link className="hover:underline" href={`/admin/bids?auction=${auctionId}`}>Bid history</Link>
      </nav>
      <header>
        <p className="text-sm text-[var(--color-text-muted)]">{event.auctionNumber} · {event.title}</p>
        <h1 className="mt-1 text-2xl font-semibold sm:text-3xl">Bid permissions</h1>
      </header>
      {!event.editable && <Alert>Permissions can be changed on approved forward or reverse events before the event ends.</Alert>}
      <EventBidPermissionForm auctionId={auctionId} editable={event.editable} emdRequired={event.emdRequired} vendors={event.vendors} lots={event.lots} />
      {event.history.length > 0 && (
        <Card className="space-y-3 p-5">
          <h2 className="text-base font-semibold">Recent permission changes</h2>
          <ul className="divide-y divide-[var(--color-border)]">
            {event.history.map((entry) => {
              const detail = entry.newValue;
              if (!detail || typeof detail !== "object" || Array.isArray(detail)) return null;
              const parties = Array.isArray(detail.vendorIds) ? detail.vendorIds.length : 0;
              const names = Array.isArray(detail.vendorIds) ? detail.vendorIds.slice(0, 3).map((id) => vendorNames.get(String(id))).filter(Boolean) : [];
              const scope = Array.isArray(detail.lotIds) ? `${detail.lotIds.length} lots` : "Entire event";
              return (
                <li key={entry.id} className="space-y-1 py-3 text-sm">
                  <p className="flex flex-wrap justify-between gap-2">
                    <strong>{entry.action === "EVENT_BID_ACCESS_GRANTED" ? "Access granted" : "Access withdrawn"}</strong>
                    <time className="text-[var(--color-text-muted)]" dateTime={entry.createdAt.toISOString()}>{formatAuctionTime(entry.createdAt, event.timezone)}</time>
                  </p>
                  <p className="text-[var(--color-text-muted)]">{entry.actor?.name ?? "Administrator"} · {parties} {parties === 1 ? "party" : "parties"} · {scope}{typeof detail.withdrawnBidCount === "number" && detail.withdrawnBidCount > 0 ? ` · ${detail.withdrawnBidCount} bids withdrawn` : ""}</p>
                  {names.length > 0 && <p>{names.join(", ")}{parties > names.length ? ` and ${parties - names.length} more` : ""}</p>}
                  {typeof detail.reason === "string" && detail.reason && <p className="break-words">{detail.reason}</p>}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </section>
  );
}
