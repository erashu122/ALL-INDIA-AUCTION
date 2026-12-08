const mebibyte = 1024 * 1024;
const vercelUploadMaxBytes = 4 * mebibyte - 64 * 1024;
const onVercel = process.env.VERCEL === "1";

function uploadLimit(value: string | undefined, defaultBytes: number) {
  const configured = Number(value);
  const bytes = Number.isSafeInteger(configured) && configured > 0 ? configured : defaultBytes;
  return onVercel ? Math.min(bytes, vercelUploadMaxBytes) : bytes;
}

export const fileStorageConfig = {
  root: process.env.LOCAL_FILE_STORAGE_DIRECTORY?.trim() || undefined,
  documentMaxBytes: uploadLimit(process.env.FILE_DOCUMENT_MAX_BYTES, 10 * mebibyte),
  mediaMaxBytes: uploadLimit(process.env.FILE_MEDIA_MAX_BYTES, 50 * mebibyte),
} as const;

export const uploadBodySizeLimit = onVercel
  ? "4mb"
  : Math.max(fileStorageConfig.documentMaxBytes, fileStorageConfig.mediaMaxBytes) + mebibyte;

export const auctionUploadLimits = {
  document: fileStorageConfig.documentMaxBytes,
  media: fileStorageConfig.mediaMaxBytes,
};

export const fileTypes = {
  document: { pdf: ["application/pdf"], doc: ["application/msword"], docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"], xls: ["application/vnd.ms-excel"], xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"], csv: ["text/csv"], txt: ["text/plain"] },
  image: { jpg: ["image/jpeg"], jpeg: ["image/jpeg"], png: ["image/png"], webp: ["image/webp"] },
  video: { mp4: ["video/mp4"], webm: ["video/webm"] },
} as const;
