import { redirect } from "next/navigation";

export default async function AdminLiveAuctionPage({ params }: { params: Promise<{ auctionId: string }> }) {
  const { auctionId } = await params;
  redirect(`/admin/auctions/${auctionId}/live`);
}
