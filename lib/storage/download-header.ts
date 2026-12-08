export function attachmentDisposition(fileName: string) {
  const name = fileName.toWellFormed().replace(/[\p{Cc}\p{Cf}/\\]/gu, "_").trim() || "download";
  const fallback = name.replace(/[^\x20-\x7e]|["%]/g, "_");
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (value) =>
    `%${value.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}
