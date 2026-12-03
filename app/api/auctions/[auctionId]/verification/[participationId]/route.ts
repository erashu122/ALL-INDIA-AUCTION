import { getAuthenticatedUser } from "@/lib/auth";
import { readVendorVerification } from "@/services/vendor-verification";
import { VendorParticipationError } from "@/services/vendor-participation";

export async function GET(request: Request, { params }: { params: Promise<{ auctionId: string; participationId: string }> }) {
  const actor = await getAuthenticatedUser();
  if (!actor) return new Response(null, { status: 401 });
  const { auctionId, participationId } = await params;
  try {
    const file = await readVendorVerification(actor, auctionId, participationId, new URL(request.url).searchParams.get("revision"));
    if (!file) return new Response(null, { status: 404 });
    return new Response(new Uint8Array(file.contents), { headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="vendor-verification.pdf"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) {
    if (error instanceof VendorParticipationError) return new Response(null, { status: 403 });
    console.error("Vendor document download failed:", error);
    return new Response(null, { status: 500 });
  }
}
