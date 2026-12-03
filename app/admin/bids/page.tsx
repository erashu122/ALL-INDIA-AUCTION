import { AdminReportWorkspace, type AdminReportParams } from "@/components/portal/admin-report-workspace";

export default async function AdminBidsPage({ searchParams }: { searchParams: Promise<AdminReportParams> }) {
  return <AdminReportWorkspace bidsOnly params={await searchParams} />;
}
