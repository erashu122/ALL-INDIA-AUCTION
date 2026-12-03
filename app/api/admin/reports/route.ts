import { getAuthenticatedUser } from "@/lib/auth";
import { adminReportCsv, getAdminReportRows, parseReportAuction, parseReportView, ReportAccessError, reports } from "@/services/admin-reports";

const maximumRows = 10_000;

export async function GET(request: Request) {
  const actor = await getAuthenticatedUser();
  if (!actor) return new Response("Sign in to download reports.", { status: 401 });
  const params = new URL(request.url).searchParams;
  const report = parseReportView(params.get("view"));
  if (!report) return new Response("Select a report.", { status: 400 });
  const auctionId = parseReportAuction(params.get("auction"));
  if (params.get("auction") && !auctionId) return new Response("Invalid auction filter.", { status: 400 });
  try {
    const rows = await getAdminReportRows(actor, report, { auctionId, limit: maximumRows + 1, export: true });
    if (rows.length > maximumRows) return new Response("This export is too large. Select a single auction and try again.", { status: 422 });
    return new Response(adminReportCsv(reports[report].columns, rows), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="auction-${report}.csv"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (error instanceof ReportAccessError) return new Response(error.message, { status: 403 });
    throw error;
  }
}
