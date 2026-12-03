import { getAuthenticatedUser } from "@/lib/auth";
import { EmdError, updateEmdRecord } from "@/services/emd";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json"
    || request.headers.get("sec-fetch-site") === "cross-site") {
    return Response.json({ error: "Submit EMD updates from the portal." }, { status: 415 });
  }
  const actor = await getAuthenticatedUser();
  if (!actor) return Response.json({ error: "Sign in to update EMD." }, { status: 401 });
  const data = await request.json().catch(() => null);
  const command = data?.command;
  if (command !== "submit" && command !== "verify" && command !== "reject" && command !== "refund") {
    return Response.json({ error: "Select a valid EMD action." }, { status: 400 });
  }
  const { id } = await params;
  try {
    const status = await updateEmdRecord(actor, id, command, typeof data.detail === "string" ? data.detail : "");
    return Response.json({ status });
  } catch (error) {
    if (error instanceof EmdError) return Response.json({ error: error.message }, { status: 422 });
    console.error("Could not update EMD", error);
    return Response.json({ error: "Could not confirm the update. Refresh the page to check its status." }, { status: 500 });
  }
}
