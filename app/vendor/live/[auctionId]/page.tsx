import { notFound } from "next/navigation";

import { LiveBidRoom } from "@/components/portal/live-bid-room";
import { requirePortalAccess } from "@/lib/auth";
import { getVendorBidRoom, LiveAuctionError } from "@/services/live-auctions";

export default async function VendorLiveAuctionPage({ params }: { params: Promise<{ auctionId: string }> }) {
  const user = await requirePortalAccess("vendor");
  const { auctionId } = await params;
  const room = await getVendorBidRoom(user, auctionId).catch((error: unknown) => {
    if (error instanceof LiveAuctionError) return null;
    throw error;
  });
  if (!room) notFound();

  return <LiveBidRoom key={room.id} room={room} />;
}
