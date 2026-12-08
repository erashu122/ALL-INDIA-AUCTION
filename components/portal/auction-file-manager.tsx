"use client";

import { useActionState, useState } from "react";

import { deleteAuctionFileAction, updateAuctionFileAccessAction, uploadAuctionFileAction, type FileActionState } from "@/app/auctions/file-actions";
import { Alert, Button, Card, Select } from "@/components/ui";

type FileEntry = { id: string; kind: "document" | "media"; label: string; type: string; mimeType: string | null; sizeInBytes: number | null; access: "PUBLIC" | "PRIVATE" | "INTERNAL"; auctionItemId: string | null; createdAt: Date; uploadedBy: { name: string } };
type Props = { auctionId: string; canManage: boolean; files: readonly FileEntry[]; lots: readonly { id: string; lotNumber: string; name: string }[]; portal: "admin" | "client"; fixedKind?: "document" | "media"; canUpload: boolean; uploadLimits: { document: number; media: number } };
const initial: FileActionState = {};

export function AuctionFileManager({ auctionId, canManage, files, lots, portal, fixedKind, canUpload, uploadLimits }: Props) {
  const [state, action, pending] = useActionState(uploadAuctionFileAction.bind(null, auctionId, portal), initial);
  const [sizeError, setSizeError] = useState("");
  const formatLimit = (bytes: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 4 }).format(bytes / 1024 / 1024) + " MiB";
  return <Card className="space-y-4">
    <h2 className="text-lg font-semibold">{fixedKind === "media" ? "Sub-event images & video" : fixedKind === "document" ? "Event documents" : "Files"}</h2>
    {canManage && !canUpload && <Alert variant="warning">Connect a private Vercel Blob store to enable event file uploads.</Alert>}
    {canManage && canUpload && <form action={action} className="grid gap-3 md:grid-cols-2"
      onChange={() => setSizeError("")}
      onSubmit={(event) => {
        const form = new FormData(event.currentTarget);
        const file = form.get("file");
        const kind = form.get("kind") === "media" ? "media" : "document";
        if (file instanceof File && file.size > uploadLimits[kind]) {
          event.preventDefault();
          setSizeError(`Choose a file no larger than ${formatLimit(uploadLimits[kind])}.`);
        }
      }}>
      <label className="space-y-1 text-sm"><span>Select a file</span><input className="block w-full text-sm" name="file" required type="file" accept={fixedKind === "media" ? "image/jpeg,image/png,image/webp,video/mp4,video/webm" : undefined} /></label>
      {fixedKind ? <input type="hidden" name="kind" value={fixedKind} /> : <Select aria-label="File category" defaultValue="document" name="kind"><option value="document">Document</option><option value="media">Image or video</option></Select>}
      {fixedKind !== "media" && <Select aria-label="Document type" defaultValue="OTHER" name="type"><option value="OTHER">Other document</option><option value="TENDER">Tender document</option><option value="TECHNICAL_SPECIFICATION">Technical specification</option><option value="EMD">EMD</option><option value="COMMERCIAL_TERMS">Commercial terms</option></Select>}
      <Select aria-label="Linked lot" name="auctionItemId"><option value="">Event-level file</option>{lots.map((lot) => <option key={lot.id} value={lot.id}>Lot {lot.lotNumber} · {lot.name}</option>)}</Select>
      <Button disabled={pending} type="submit">{pending ? "Uploading…" : "Upload private file"}</Button>
      <p className="text-sm text-[var(--color-text-muted)] md:col-span-2">
        {fixedKind ? `File limit ${formatLimit(uploadLimits[fixedKind])}` : `Document limit ${formatLimit(uploadLimits.document)} · Media limit ${formatLimit(uploadLimits.media)}`}
      </p>
      {(sizeError || state.error) && <Alert variant="danger" className="md:col-span-2">{sizeError || state.error}</Alert>}
      {!sizeError && state.success && <Alert variant="success" className="md:col-span-2">{state.success}</Alert>}
    </form>}
    <div className="space-y-3">{files.length ? files.map((file) => <FileRow auctionId={auctionId} canManage={canManage} file={file} key={`${file.kind}-${file.id}`} portal={portal} />) : <p className="text-sm text-[var(--color-text-muted)]">No files attached.</p>}</div>
  </Card>;
}
function FileRow({ auctionId, canManage, file, portal }: { auctionId: string; canManage: boolean; file: FileEntry; portal: "admin" | "client" }) {
  const [deleteState, deleteAction, deleting] = useActionState(deleteAuctionFileAction.bind(null, auctionId, portal, file.kind, file.id), initial);
  const [accessState, accessAction, savingAccess] = useActionState(updateAuctionFileAccessAction.bind(null, auctionId, portal, file.kind, file.id), initial);
  return <div className="border-t border-[var(--color-border)] pt-3"><div className="flex flex-wrap items-center justify-between gap-3"><div><a className="font-medium text-[var(--color-brand-text)] hover:underline" href={`/api/auctions/${auctionId}/files/${file.kind}/${file.id}`}>{file.label}</a><p className="mt-1 text-xs text-[var(--color-text-muted)]">{file.type} · {file.sizeInBytes ?? 0} bytes · {file.uploadedBy.name} · {file.createdAt.toLocaleString()}</p></div>{canManage ? <div className="flex gap-2"><form action={accessAction}><Select defaultValue={file.access} name="access"><option value="PRIVATE">Private</option><option value="INTERNAL">Internal</option><option value="PUBLIC">Public</option></Select><Button disabled={savingAccess} size="sm" type="submit" variant="outline">Save</Button></form><form action={deleteAction}><Button disabled={deleting} size="sm" type="submit" variant="danger">Delete</Button></form></div> : null}</div>{deleteState.error || accessState.error ? <Alert className="mt-2" variant="danger">{deleteState.error ?? accessState.error}</Alert> : null}</div>;
}
