/** Filter MIME/charset labels; arbitrary header parameters/values never cross the boundary. */
export function documentType(value: string | undefined): {
  contentType: string | null;
  charset: string | null;
} {
  if (!value || value.length > 256) return { contentType: null, charset: null };
  const parts = value.toLowerCase().split(";");
  const mime = parts.shift()?.trim();
  const known = [
    "text/html",
    "application/xhtml+xml",
    "text/plain",
    "application/json",
    "application/pdf",
    "application/octet-stream",
    "image/svg+xml",
    "text/xml",
    "application/xml",
  ];
  const contentType = mime && known.includes(mime) ? mime : "unsupported";
  const charsets = parts.filter((part) => /^\s*charset\s*=/u.test(part));
  if (!charsets.length) return { contentType, charset: null };
  const label = charsets[0]
    ?.split("=")
    .slice(1)
    .join("=")
    .trim()
    .replace(/^"([^"]*)"$/, "$1");
  const charset =
    charsets.length !== 1
      ? "unsupported"
      : label === "utf-8" || label === "utf8"
        ? "utf-8"
        : label === "ascii" || label === "us-ascii"
          ? "us-ascii"
          : "unsupported";
  return { contentType, charset };
}
