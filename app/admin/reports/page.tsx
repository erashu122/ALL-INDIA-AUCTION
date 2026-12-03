import { AdminReportWorkspace, type AdminReportParams } from "@/components/portal/admin-report-workspace";

export default async function AdminReportsPage({ searchParams }: { searchParams: Promise<AdminReportParams> }) {
  return <AdminReportWorkspace params={await searchParams} />;
}
