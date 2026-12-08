import Link from "next/link";
import { notFound } from "next/navigation";

import { AuctionFileManager } from "@/components/portal/auction-file-manager";
import { auctionUploadLimits } from "@/config/file-storage";
import { requirePortalAccess } from "@/lib/auth";
import { auctionUploadsAvailable } from "@/lib/storage/auction-file-storage";
import { getAuthorizedAuctionDraft } from "@/services/auction-drafts";
import { listAuctionFiles } from "@/services/auction-files";

export default async function EventFilesPage({ params, searchParams }: {
  params: Promise<{ auctionId: string }>;
  searchParams: Promise<{ kind?: string }>;
}) {
  const actor = await requirePortalAccess("admin");
  const [{ auctionId }, options] = await Promise.all([params, searchParams]);
  const event = await getAuthorizedAuctionDraft(actor, auctionId);
  if (!event) notFound();
  const files = await listAuctionFiles(actor, auctionId);
  const kind = options.kind === "media" ? "media" : "document";
  const entries = kind === "document"
    ? files.documents.map((file) => ({ ...file, kind: "document" as const, label: file.fileName ?? file.name }))
    : files.media.map((file) => ({ ...file, kind: "media" as const, label: file.fileName ?? file.type }));
  const href = `/admin/auctions/${auctionId}/files`;
  return <div className="mx-auto max-w-5xl space-y-3">
    <nav aria-label="Event file type" className="flex gap-2 text-sm font-semibold text-[var(--color-brand-text)]">
      <Link className="rounded-md p-2 hover:underline" href={href} aria-current={kind === "document" ? "page" : undefined}>Documents</Link>
      <Link className="rounded-md p-2 hover:underline" href={`${href}?kind=media`} aria-current={kind === "media" ? "page" : undefined}>Sub-event images & video</Link>
    </nav>
    <AuctionFileManager auctionId={auctionId} portal="admin" canManage={["DRAFT", "SUBMITTED", "UNDER_REVIEW"].includes(event.status)}
      canUpload={auctionUploadsAvailable()} uploadLimits={auctionUploadLimits} fixedKind={kind} files={entries} lots={files.items} />
  </div>;
}
