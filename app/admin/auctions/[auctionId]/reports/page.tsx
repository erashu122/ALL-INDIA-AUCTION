import { AdminReportWorkspace, type AdminReportParams } from "@/components/portal/admin-report-workspace";

export default async function EventReportsPage({ params, searchParams }: { params: Promise<{ auctionId: string }>; searchParams: Promise<AdminReportParams> }) {
  const [{ auctionId }, query] = await Promise.all([params, searchParams]);
  return <AdminReportWorkspace params={query} eventId={auctionId} />;
}
