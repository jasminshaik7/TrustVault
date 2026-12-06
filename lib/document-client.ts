import type { ViewerState } from "@/components/DocumentViewerModal";

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatMimeBadge(mimeType: string): string {
  switch (mimeType.toLowerCase()) {
    case "application/pdf":
      return "PDF";
    case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
      return "DOCX";
    case "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
      return "XLSX";
    case "text/plain":
      return "TXT";
    case "image/png":
      return "PNG";
    case "image/jpeg":
      return "JPEG";
    default:
      return "FILE";
  }
}

export function isInlinePreviewSupported(mimeType: string): boolean {
  const m = mimeType.toLowerCase();
  return (
    m === "application/pdf" ||
    m === "text/plain" ||
    m === "image/png" ||
    m === "image/jpeg"
  );
}

export function formatTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export async function fetchDocumentForView(
  docId: string,
  title: string,
  mimeType: string
): Promise<{ viewer?: ViewerState; error?: string }> {
  const res = await fetch(
    `/api/documents/${encodeURIComponent(docId)}/access?intent=view`,
    { cache: "no-store" }
  );

  if (!res.ok) {
    let message = "Unable to view document.";
    try {
      const payload = (await res.json()) as { error?: string };
      if (payload.error) message = payload.error;
    } catch {
      // Keep fallback message
    }
    return { error: message };
  }

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const textContent =
    mimeType.toLowerCase() === "text/plain" ? await blob.text() : undefined;

  return {
    viewer: {
      title,
      mimeType: mimeType.toLowerCase(),
      objectUrl,
      textContent,
    },
  };
}

export async function downloadDocumentFromServer(
  docId: string,
  fallbackTitle: string
): Promise<{ error?: string }> {
  const res = await fetch(
    `/api/documents/${encodeURIComponent(docId)}/access?intent=download`,
    { cache: "no-store" }
  );

  if (!res.ok) {
    let message = "Unable to download document.";
    try {
      const payload = (await res.json()) as { error?: string };
      if (payload.error) message = payload.error;
    } catch {
      // Keep fallback message
    }
    return { error: message };
  }

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = fallbackTitle || "document";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);

  return {};
}
