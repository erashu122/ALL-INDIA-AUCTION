import { randomUUID } from "node:crypto";
import { del, get, put } from "@vercel/blob";

import { localFileStorage, type FileStorage } from "./local-file-storage.ts";

export class AuctionFileStorageError extends Error {}

export const maximumManagedFileBytes = 3 * 1024 * 1024;

export function auctionUploadsAvailable() {
  return process.env.NODE_ENV !== "production" || Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

function blobToken() {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) throw new AuctionFileStorageError("Connect a private Vercel Blob store before uploading event files.");
  return token;
}

export const auctionFileStorage: FileStorage = {
  createKey(scope) {
    if (process.env.NODE_ENV !== "production" && !process.env.BLOB_READ_WRITE_TOKEN) return localFileStorage.createKey(scope);
    blobToken();
    return `managed/${scope}/${randomUUID()}`;
  },
  async put(key, data) {
    if (!key.startsWith("managed/")) return localFileStorage.put(key, data);
    if (data.byteLength > maximumManagedFileBytes) throw new AuctionFileStorageError("Event uploads must be 3 MB or smaller on managed storage.");
    await put(key, Buffer.from(data), { token: blobToken(), access: "private", contentType: "application/octet-stream", addRandomSuffix: false });
  },
  async get(key) {
    if (!key.startsWith("managed/")) return localFileStorage.get(key);
    const file = await get(key, { token: blobToken(), access: "private" });
    if (!file || file.statusCode !== 200 || !file.stream) throw new AuctionFileStorageError("File is unavailable in managed storage.");
    return new Uint8Array(await new Response(file.stream).arrayBuffer());
  },
  async delete(key) {
    if (!key.startsWith("managed/")) return localFileStorage.delete(key);
    await del(key, { token: blobToken() });
  },
};
