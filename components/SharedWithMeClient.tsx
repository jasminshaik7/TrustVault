"use client";

import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/components/ToastProvider";
import {
  DocumentViewerModal,
  type ViewerState,
} from "@/components/DocumentViewerModal";
import {
  downloadDocumentFromServer,
  fetchDocumentForView,
  formatBytes,
  formatMimeBadge,
  formatTimestamp,
  isInlinePreviewSupported,
} from "@/lib/document-client";

type SharedDocument = {
  shareId: string;
  id: string;
  title: string;
  mimeType: string;
  sizeBytes: number;
  permission: "view" | "download";
  sharedAt: string;
  sharedByEmail: string | null;
};

export function SharedWithMeClient() {
  const { showToast } = useToast();

  const [documents, setDocuments] = useState<SharedDocument[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyDocId, setBusyDocId] = useState<string | null>(null);
  const [viewer, setViewer] = useState<ViewerState | null>(null);

  const loadShared = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/documents", { cache: "no-store" });
      const data = (await res.json()) as {
        sharedWithMe?: SharedDocument[];
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? "Unable to load shared documents.");
        return;
      }
      setDocuments(data.sharedWithMe ?? []);
    } catch {
      setError("Network error while loading shared documents.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function initialLoad() {
      try {
        const res = await fetch("/api/documents", { cache: "no-store" });
        const data = (await res.json()) as {
          sharedWithMe?: SharedDocument[];
          error?: string;
        };

        if (!active) return;

        if (!res.ok) {
          setError(data.error ?? "Unable to load shared documents.");
        } else {
          setDocuments(data.sharedWithMe ?? []);
        }
      } catch {
        if (active) {
          setError("Network error while loading shared documents.");
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void initialLoad();
    return () => {
      active = false;
    };
  }, []);

  async function handleView(doc: SharedDocument) {
    setBusyDocId(doc.id);
    try {
      const result = await fetchDocumentForView(
        doc.id,
        doc.title,
        doc.mimeType
      );
      if (result.error) {
        showToast({
          type: "error",
          title: "Access denied or unavailable",
          description: result.error,
        });
        loadShared();
      } else if (result.viewer) {
        setViewer(result.viewer);
      }
    } finally {
      setBusyDocId(null);
    }
  }

  async function handleDownload(doc: SharedDocument) {
    if (doc.permission !== "download") return;
    setBusyDocId(doc.id);
    try {
      const result = await downloadDocumentFromServer(doc.id, doc.title);
      if (result.error) {
        showToast({
          type: "error",
          title: "Download failed",
          description: result.error,
        });
        loadShared();
      } else {
        showToast({
          type: "success",
          title: "Download started",
          description: `"${doc.title}" streamed securely.`,
        });
      }
    } finally {
      setBusyDocId(null);
    }
  }

  function handleCloseViewer() {
    if (viewer?.objectUrl) {
      URL.revokeObjectURL(viewer.objectUrl);
    }
    setViewer(null);
  }

  return (
    <div>
      <div className="mb-10 flex flex-wrap items-end justify-between gap-4 border-b border-[#DCD7CA] pb-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[#9B6949]">
            Received Access
          </p>
          <h1 className="mt-2 font-serif text-4xl tracking-tight">
            Shared With Me
          </h1>
          <p className="mt-2 text-sm text-[#777367]">
            Documents shared with your verified account. Permissions are
            re-checked on the server on every request.
          </p>
        </div>

        <button
          type="button"
          onClick={loadShared}
          disabled={isLoading}
          className="rounded-full border border-[#C9C2B4] px-4 py-2 text-xs font-semibold text-[#3F4D41] transition hover:bg-[#EAE6DA]"
        >
          {isLoading ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-2xl border border-[#C26D53] bg-[#FBF0EC] px-4 py-3 text-sm text-[#7A2E1B]"
        >
          {error}
        </div>
      )}

      {isLoading ? (
        <div className="rounded-[2rem] border border-[#E1DACB] bg-[#FAF8F1] p-12 text-center text-sm text-[#777367] md:p-16">
          Loading shared documents...
        </div>
      ) : documents.length === 0 ? (
        <div className="rounded-[2rem] border border-[#E1DACB] bg-[#FAF8F1] p-12 text-center md:p-16">
          <p className="font-serif text-xl text-[#252B27]">
            No documents have been shared with you yet.
          </p>
          <p className="mt-2 text-sm text-[#777367]">
            When another TrustVault member shares a file with your email, it
            will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {documents.map((doc) => {
            const isBusy = busyDocId === doc.id;
            const canPreview = isInlinePreviewSupported(doc.mimeType);

            return (
              <article
                key={doc.shareId}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E1DACB] bg-[#FAF8F1] p-5 shadow-sm md:flex-row md:items-center"
              >
                <div className="flex min-w-0 items-center gap-4">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#DCE5D8] text-xs font-bold text-[#24483B]">
                    {formatMimeBadge(doc.mimeType)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-base font-semibold text-[#252B27]">
                        {doc.title}
                      </h2>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                          doc.permission === "download"
                            ? "bg-[#E5EBDD] text-[#24483B]"
                            : "bg-[#F6EDE3] text-[#9B6949]"
                        }`}
                      >
                        {doc.permission === "download"
                          ? "Can download"
                          : "View only"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#8A8579]">
                      Shared by{" "}
                      <span className="font-medium text-[#252B27]">
                        {doc.sharedByEmail ?? "Owner"}
                      </span>{" "}
                      · {formatBytes(doc.sizeBytes)} ·{" "}
                      {formatTimestamp(doc.sharedAt)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {canPreview ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleView(doc)}
                      className="rounded-full bg-[#24483B] px-5 py-2 text-xs font-semibold text-white transition hover:bg-[#18372C] disabled:opacity-50"
                    >
                      View
                    </button>
                  ) : (
                    doc.permission === "view" && (
                      <span className="text-xs text-[#8A8579]">
                        Inline preview unavailable for {formatMimeBadge(doc.mimeType)}
                      </span>
                    )
                  )}

                  {doc.permission === "download" && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDownload(doc)}
                      className="rounded-full border border-[#C9C2B4] px-5 py-2 text-xs font-semibold text-[#24483B] transition hover:bg-[#E5EBDD] disabled:opacity-50"
                    >
                      Download
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <DocumentViewerModal viewer={viewer} onClose={handleCloseViewer} />
    </div>
  );
}
