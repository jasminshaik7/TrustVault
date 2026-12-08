"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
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

type OwnedDocument = {
  id: string;
  title: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
};

type DocumentShareItem = {
  shareId: string;
  recipientEmail: string | null;
  permission: "view" | "download";
  createdAt: string;
  updatedAt: string;
};

type AuditLogItem = {
  seq: number;
  id: string;
  action: string;
  actorEmail: string;
  documentId: string | null;
  documentTitle: string | null;
  targetEmail: string | null;
  metadata: Record<string, unknown>;
  prevHash: string;
  entryHash: string;
  createdAt: string;
};

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;

export function MyDocumentsClient() {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [documents, setDocuments] = useState<OwnedDocument[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [isLoadingDocs, setIsLoadingDocs] = useState(true);
  const [isLoadingAudit, setIsLoadingAudit] = useState(true);
  const [docsError, setDocsError] = useState<string | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);

  // Upload state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = useState("");
  const [isUploading, setIsUploading] = useState(false);

  // Viewer & action state
  const [viewer, setViewer] = useState<ViewerState | null>(null);
  const [busyDocId, setBusyDocId] = useState<string | null>(null);
  const [confirmDeleteDocId, setConfirmDeleteDocId] = useState<string | null>(
    null
  );

  // Share dialog state
  const [shareDoc, setShareDoc] = useState<OwnedDocument | null>(null);
  const [shares, setShares] = useState<DocumentShareItem[]>([]);
  const [isLoadingShares, setIsLoadingShares] = useState(false);
  const [recipientEmail, setRecipientEmail] = useState("");
  const [sharePermission, setSharePermission] = useState<"view" | "download">(
    "view"
  );
  const [isSubmittingShare, setIsSubmittingShare] = useState(false);
  const [busyShareId, setBusyShareId] = useState<string | null>(null);
  const [confirmRevokeShareId, setConfirmRevokeShareId] = useState<
    string | null
  >(null);

  const loadDocuments = useCallback(async () => {
    setIsLoadingDocs(true);
    setDocsError(null);
    try {
      const res = await fetch("/api/documents", { cache: "no-store" });
      const data = (await res.json()) as {
        owned?: OwnedDocument[];
        error?: string;
      };
      if (!res.ok) {
        setDocsError(data.error ?? "Unable to load your documents.");
        return;
      }
      setDocuments(data.owned ?? []);
    } catch {
      setDocsError("Network error while loading documents.");
    } finally {
      setIsLoadingDocs(false);
    }
  }, []);

  const loadAuditLogs = useCallback(async () => {
    setIsLoadingAudit(true);
    setAuditError(null);
    try {
      const res = await fetch("/api/audit", { cache: "no-store" });
      const data = (await res.json()) as {
        logs?: AuditLogItem[];
        error?: string;
      };
      if (!res.ok) {
        setAuditError(data.error ?? "Unable to load audit logs.");
        return;
      }
      setAuditLogs(data.logs ?? []);
    } catch {
      setAuditError("Network error while loading audit logs.");
    } finally {
      setIsLoadingAudit(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function initialLoad() {
      try {
        const [docsRes, auditRes] = await Promise.all([
          fetch("/api/documents", { cache: "no-store" }),
          fetch("/api/audit", { cache: "no-store" }),
        ]);

        const docsData = (await docsRes.json()) as {
          owned?: OwnedDocument[];
          error?: string;
        };
        const auditData = (await auditRes.json()) as {
          logs?: AuditLogItem[];
          error?: string;
        };

        if (!active) return;

        if (!docsRes.ok) {
          setDocsError(docsData.error ?? "Unable to load your documents.");
        } else {
          setDocuments(docsData.owned ?? []);
        }

        if (!auditRes.ok) {
          setAuditError(auditData.error ?? "Unable to load audit logs.");
        } else {
          setAuditLogs(auditData.logs ?? []);
        }
      } catch {
        if (active) {
          setDocsError("Network error while loading documents.");
          setAuditError("Network error while loading audit logs.");
        }
      } finally {
        if (active) {
          setIsLoadingDocs(false);
          setIsLoadingAudit(false);
        }
      }
    }

    void initialLoad();
    return () => {
      active = false;
    };
  }, []);

  async function loadSharesForDocument(docId: string) {
    setIsLoadingShares(true);
    try {
      const res = await fetch(
        `/api/documents/${encodeURIComponent(docId)}/share`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as {
        shares?: DocumentShareItem[];
        error?: string;
      };
      if (!res.ok) {
        showToast({
          type: "error",
          title: "Could not load shares",
          description: data.error ?? "Please try again.",
        });
        setShares([]);
        return;
      }
      setShares(data.shares ?? []);
    } catch {
      showToast({
        type: "error",
        title: "Network error",
        description: "Unable to load document shares.",
      });
    } finally {
      setIsLoadingShares(false);
    }
  }

  function openShareDialog(doc: OwnedDocument) {
    setShareDoc(doc);
    setRecipientEmail("");
    setSharePermission("view");
    setConfirmRevokeShareId(null);
    loadSharesForDocument(doc.id);
  }

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedFile || isUploading) {
      showToast({
        type: "warning",
        title: "No file selected",
        description: "Please choose a supported file to upload.",
      });
      return;
    }

    if (selectedFile.size <= 0) {
      showToast({
        type: "error",
        title: "Empty file",
        description: "Uploaded file cannot be empty.",
      });
      return;
    }

    if (selectedFile.size > MAX_FILE_SIZE_BYTES) {
      showToast({
        type: "error",
        title: "File too large",
        description: "Maximum allowed file size is 10 MB.",
      });
      return;
    }

    setIsUploading(true);

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      if (uploadTitle.trim()) {
        formData.append("title", uploadTitle.trim());
      }

      const res = await fetch("/api/documents/upload", {
        method: "POST",
        body: formData,
      });

      const data = (await res.json()) as {
        document?: { id: string; title: string };
        error?: string;
      };

      if (!res.ok) {
        showToast({
          type: "error",
          title: "Upload failed",
          description: data.error ?? "Could not upload document.",
        });
        return;
      }

      showToast({
        type: "success",
        title: "Document uploaded",
        description: `"${data.document?.title ?? selectedFile.name}" is now stored privately.`,
      });

      setSelectedFile(null);
      setUploadTitle("");
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      await Promise.all([loadDocuments(), loadAuditLogs()]);
    } catch {
      showToast({
        type: "error",
        title: "Upload failed",
        description: "Network error during upload.",
      });
    } finally {
      setIsUploading(false);
    }
  }

  async function handleView(doc: OwnedDocument) {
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
          title: "Preview unavailable",
          description: result.error,
        });
      } else if (result.viewer) {
        setViewer(result.viewer);
        loadAuditLogs();
      }
    } finally {
      setBusyDocId(null);
    }
  }

  async function handleDownload(doc: OwnedDocument) {
    setBusyDocId(doc.id);
    try {
      const result = await downloadDocumentFromServer(doc.id, doc.title);
      if (result.error) {
        showToast({
          type: "error",
          title: "Download failed",
          description: result.error,
        });
      } else {
        showToast({
          type: "success",
          title: "Download started",
          description: `"${doc.title}" streamed securely.`,
        });
        loadAuditLogs();
      }
    } finally {
      setBusyDocId(null);
    }
  }

  async function handleDeleteDocument(doc: OwnedDocument) {
    setBusyDocId(doc.id);
    try {
      const res = await fetch(
        `/api/documents/${encodeURIComponent(doc.id)}`,
        { method: "DELETE" }
      );
      const data = (await res.json()) as {
        deleted?: boolean;
        storageCleanupPending?: boolean;
        error?: string;
        message?: string;
      };

      if (!res.ok) {
        showToast({
          type: "error",
          title: "Delete failed",
          description: data.error ?? "Unable to delete document.",
        });
        return;
      }

      setConfirmDeleteDocId(null);
      if (shareDoc?.id === doc.id) {
        setShareDoc(null);
      }

      showToast({
        type: data.storageCleanupPending ? "warning" : "success",
        title: "Document deleted",
        description:
          data.message ?? `"${doc.title}" and its active shares were removed.`,
      });

      await Promise.all([loadDocuments(), loadAuditLogs()]);
    } catch {
      showToast({
        type: "error",
        title: "Delete failed",
        description: "Network error while deleting document.",
      });
    } finally {
      setBusyDocId(null);
    }
  }

  async function handleCreateShare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!shareDoc || isSubmittingShare) return;

    const trimmed = recipientEmail.trim();
    if (!trimmed) {
      showToast({
        type: "warning",
        title: "Email required",
        description: "Enter the recipient's verified TrustVault email.",
      });
      return;
    }

    setIsSubmittingShare(true);
    try {
      const res = await fetch(
        `/api/documents/${encodeURIComponent(shareDoc.id)}/share`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            recipientEmail: trimmed,
            permission: sharePermission,
          }),
        }
      );

      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        showToast({
          type: "error",
          title: "Share failed",
          description: data.error ?? "Could not share document.",
        });
        return;
      }

      showToast({
        type: "success",
        title: "Document shared",
        description: `${trimmed} granted "${sharePermission}" access.`,
      });
      setRecipientEmail("");
      await Promise.all([
        loadSharesForDocument(shareDoc.id),
        loadAuditLogs(),
      ]);
    } catch {
      showToast({
        type: "error",
        title: "Share failed",
        description: "Network error while sharing document.",
      });
    } finally {
      setIsSubmittingShare(false);
    }
  }

  async function handlePermissionChange(
    share: DocumentShareItem,
    nextPermission: "view" | "download"
  ) {
    if (!shareDoc || busyShareId) return;
    setBusyShareId(share.shareId);
    try {
      const res = await fetch(
        `/api/documents/${encodeURIComponent(shareDoc.id)}/share`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            shareId: share.shareId,
            permission: nextPermission,
          }),
        }
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        showToast({
          type: "error",
          title: "Update failed",
          description: data.error ?? "Could not update permission.",
        });
        return;
      }

      showToast({
        type: "success",
        title: "Permission updated",
        description: `${share.recipientEmail ?? "Recipient"} set to "${nextPermission}".`,
      });
      await Promise.all([
        loadSharesForDocument(shareDoc.id),
        loadAuditLogs(),
      ]);
    } catch {
      showToast({
        type: "error",
        title: "Update failed",
        description: "Network error while updating permission.",
      });
    } finally {
      setBusyShareId(null);
    }
  }

  async function handleRevokeShare(share: DocumentShareItem) {
    if (!shareDoc || busyShareId) return;
    setBusyShareId(share.shareId);
    try {
      const res = await fetch(
        `/api/documents/${encodeURIComponent(shareDoc.id)}/share?shareId=${encodeURIComponent(share.shareId)}`,
        { method: "DELETE" }
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        showToast({
          type: "error",
          title: "Revocation failed",
          description: data.error ?? "Could not revoke share.",
        });
        return;
      }

      setConfirmRevokeShareId(null);
      showToast({
        type: "success",
        title: "Access revoked",
        description: `${share.recipientEmail ?? "Recipient"} can no longer access this document.`,
      });
      await Promise.all([
        loadSharesForDocument(shareDoc.id),
        loadAuditLogs(),
      ]);
    } catch {
      showToast({
        type: "error",
        title: "Revocation failed",
        description: "Network error while revoking share.",
      });
    } finally {
      setBusyShareId(null);
    }
  }

  function handleCloseViewer() {
    if (viewer?.objectUrl) {
      URL.revokeObjectURL(viewer.objectUrl);
    }
    setViewer(null);
  }

  return (
    <div className="space-y-16 md:space-y-20">
      {/* Upload Card */}
      <section className="rounded-[2rem] border border-[#E1DACB] bg-[#FAF8F1] p-6 shadow-lg shadow-[#554A37]/5 md:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E7E0D3] pb-5">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#9B6949]">
              Private Storage
            </p>
            <h2 className="mt-1 font-serif text-2xl">Upload a Document</h2>
          </div>
          <span className="rounded-full bg-[#E5EBDD] px-3.5 py-1.5 text-xs font-medium text-[#24483B]">
            PDF, DOCX, XLSX, TXT, PNG, JPEG · Max 10 MB
          </span>
        </div>

        <form onSubmit={handleUpload} className="mt-6 grid gap-4 md:grid-cols-[1.2fr_1fr_auto] md:items-end">
          <div>
            <label
              htmlFor="upload-file"
              className="block text-xs font-semibold uppercase tracking-wider text-[#706E63]"
            >
              Select file
            </label>
            <input
              ref={fileInputRef}
              id="upload-file"
              type="file"
              accept=".pdf,.docx,.xlsx,.txt,.png,.jpg,.jpeg"
              disabled={isUploading}
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                setSelectedFile(file);
                if (file && !uploadTitle) {
                  setUploadTitle(file.name);
                }
              }}
              className="mt-1.5 w-full rounded-xl border border-[#D6D0C2] bg-white/80 px-3.5 py-2.5 text-sm text-[#252B27] file:mr-3 file:rounded-full file:border-0 file:bg-[#24483B] file:px-3.5 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-[#18372C]"
            />
          </div>

          <div>
            <label
              htmlFor="upload-title"
              className="block text-xs font-semibold uppercase tracking-wider text-[#706E63]"
            >
              Document title (optional)
            </label>
            <input
              id="upload-title"
              type="text"
              maxLength={255}
              disabled={isUploading}
              value={uploadTitle}
              onChange={(e) => setUploadTitle(e.target.value)}
              placeholder="e.g. Board Proposal.pdf"
              className="mt-1.5 w-full rounded-xl border border-[#D6D0C2] bg-white/80 px-4 py-2.5 text-sm text-[#252B27] placeholder-[#A69D8E] outline-none focus:border-[#24483B] focus:ring-2 focus:ring-[#24483B]/15"
            />
          </div>

          <button
            type="submit"
            disabled={isUploading || !selectedFile}
            className="rounded-full bg-[#24483B] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#18372C] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isUploading ? "Uploading..." : "Upload securely"}
          </button>
        </form>
      </section>

      {/* Owned Documents List */}
      <section>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#9B6949]">
              Your Collection
            </p>
            <h2 className="mt-1 font-serif text-3xl">My Documents</h2>
          </div>
          <button
            type="button"
            onClick={loadDocuments}
            disabled={isLoadingDocs}
            className="rounded-full border border-[#C9C2B4] px-4 py-2 text-xs font-semibold text-[#3F4D41] transition hover:bg-[#EAE6DA]"
          >
            {isLoadingDocs ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        {docsError && (
          <div
            role="alert"
            className="mb-4 rounded-2xl border border-[#C26D53] bg-[#FBF0EC] px-4 py-3 text-sm text-[#7A2E1B]"
          >
            {docsError}
          </div>
        )}

        {isLoadingDocs ? (
          <div className="rounded-[2rem] border border-[#E1DACB] bg-[#FAF8F1] p-10 text-center text-sm text-[#777367]">
            Loading your private documents...
          </div>
        ) : documents.length === 0 ? (
          <div className="rounded-[2rem] border border-[#E1DACB] bg-[#FAF8F1] p-10 text-center">
            <p className="font-serif text-xl text-[#252B27]">
              No documents in your archive yet.
            </p>
            <p className="mt-2 text-sm text-[#777367]">
              Upload a PDF, DOCX, XLSX, TXT, PNG, or JPEG file above to get
              started.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {documents.map((doc) => {
              const isBusy = busyDocId === doc.id;
              const canPreview = isInlinePreviewSupported(doc.mimeType);
              const isConfirmingDelete = confirmDeleteDocId === doc.id;

              return (
                <article
                  key={doc.id}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E1DACB] bg-[#FAF8F1] p-5 shadow-sm md:flex-row md:items-center"
                >
                  <div className="flex min-w-0 items-center gap-4">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#E8D8C7] text-xs font-bold text-[#514B3E]">
                      {formatMimeBadge(doc.mimeType)}
                    </div>
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-semibold text-[#252B27]">
                        {doc.title}
                      </h3>
                      <p className="mt-1 text-xs text-[#8A8579]">
                        {formatBytes(doc.sizeBytes)} · Uploaded{" "}
                        {formatTimestamp(doc.createdAt)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {canPreview && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleView(doc)}
                        className="rounded-full border border-[#C9C2B4] px-4 py-2 text-xs font-semibold text-[#24483B] transition hover:bg-[#E5EBDD] disabled:opacity-50"
                      >
                        View
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDownload(doc)}
                      className="rounded-full border border-[#C9C2B4] px-4 py-2 text-xs font-semibold text-[#3F4D41] transition hover:bg-[#EAE6DA] disabled:opacity-50"
                    >
                      Download
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openShareDialog(doc)}
                      className="rounded-full bg-[#24483B] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#18372C] disabled:opacity-50"
                    >
                      Share
                    </button>

                    {isConfirmingDelete ? (
                      <div className="flex items-center gap-1.5 rounded-full border border-[#C26D53] bg-[#FBF0EC] px-2 py-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDeleteDocument(doc)}
                          className="rounded-full bg-[#7A2E1B] px-3 py-1 text-xs font-semibold text-white hover:opacity-90"
                        >
                          Confirm delete
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteDocId(null)}
                          className="px-2 py-1 text-xs font-medium text-[#7A2E1B]"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteDocId(doc.id)}
                        className="rounded-full border border-[#C26D53]/50 px-4 py-2 text-xs font-semibold text-[#7A2E1B] transition hover:bg-[#FBF0EC] disabled:opacity-50"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Audit Log Section */}
      <section id="audit-log" className="scroll-mt-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#9B6949]">
              Tamper-Evident Trail
            </p>
            <h2 className="mt-1 font-serif text-3xl">Audit Log</h2>
          </div>
          <button
            type="button"
            onClick={loadAuditLogs}
            disabled={isLoadingAudit}
            className="rounded-full border border-[#C9C2B4] px-4 py-2 text-xs font-semibold text-[#3F4D41] transition hover:bg-[#EAE6DA]"
          >
            {isLoadingAudit ? "Refreshing..." : "Refresh log"}
          </button>
        </div>

        {auditError && (
          <div
            role="alert"
            className="mb-4 rounded-2xl border border-[#C26D53] bg-[#FBF0EC] px-4 py-3 text-sm text-[#7A2E1B]"
          >
            {auditError}
          </div>
        )}

        {isLoadingAudit ? (
          <div className="rounded-[2rem] border border-[#E1DACB] bg-[#FAF8F1] p-8 text-center text-sm text-[#777367]">
            Loading audit history...
          </div>
        ) : auditLogs.length === 0 ? (
          <div className="rounded-[2rem] border border-[#E1DACB] bg-[#FAF8F1] p-8 text-center text-sm text-[#777367]">
            No audit events recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-[1.5rem] border border-[#E1DACB] bg-[#FAF8F1] shadow-sm">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="border-b border-[#E7E0D3] bg-[#EAE6DA]/60 text-[10px] font-semibold uppercase tracking-wider text-[#706E63]">
                <tr>
                  <th className="px-4 py-3">#</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Document</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Target</th>
                  <th className="px-4 py-3">Time</th>
                  <th className="px-4 py-3">Hash</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE4D8]">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#F3EFE5]/60">
                    <td className="px-4 py-3 font-mono text-[#8A8579]">
                      {log.seq}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-[#E5EBDD] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#24483B]">
                        {log.action}
                      </span>
                    </td>
                    <td className="max-w-[180px] truncate px-4 py-3 font-medium text-[#252B27]">
                      {log.documentTitle ?? "—"}
                    </td>
                    <td className="max-w-[180px] truncate px-4 py-3 text-[#777367]">
                      {log.actorEmail}
                    </td>
                    <td className="max-w-[160px] truncate px-4 py-3 text-[#777367]">
                      {log.targetEmail ?? "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-[#8A8579]">
                      {formatTimestamp(log.createdAt)}
                    </td>
                    <td
                      className="px-4 py-3 font-mono text-[11px] text-[#9B6949]"
                      title={log.entryHash}
                    >
                      {log.entryHash.slice(0, 12)}…
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Share Management Modal */}
      {shareDoc && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#252B27]/65 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={`Share ${shareDoc.title}`}
        >
          <div className="w-full max-w-xl rounded-[2rem] border border-[#DCD7CA] bg-[#FAF8F1] p-6 shadow-2xl md:p-8">
            <div className="flex items-start justify-between gap-4 border-b border-[#E7E0D3] pb-4">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#9B6949]">
                  Access Control
                </p>
                <h3 className="mt-1 truncate font-serif text-2xl">
                  Share &ldquo;{shareDoc.title}&rdquo;
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShareDoc(null)}
                className="rounded-full border border-[#C9C2B4] px-3.5 py-1.5 text-xs font-semibold text-[#3F4D41] hover:bg-[#EAE6DA]"
              >
                Close ✕
              </button>
            </div>

            <form onSubmit={handleCreateShare} className="mt-5 space-y-4">
              <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
                <div>
                  <label
                    htmlFor="share-email"
                    className="block text-xs font-semibold uppercase tracking-wider text-[#706E63]"
                  >
                    Verified recipient email
                  </label>
                  <input
                    id="share-email"
                    type="email"
                    required
                    disabled={isSubmittingShare}
                    value={recipientEmail}
                    onChange={(e) => setRecipientEmail(e.target.value)}
                    placeholder="colleague@example.com"
                    className="mt-1.5 w-full rounded-xl border border-[#D6D0C2] bg-white/80 px-4 py-2.5 text-sm text-[#252B27] outline-none focus:border-[#24483B]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="share-permission"
                    className="block text-xs font-semibold uppercase tracking-wider text-[#706E63]"
                  >
                    Permission
                  </label>
                  <select
                    id="share-permission"
                    disabled={isSubmittingShare}
                    value={sharePermission}
                    onChange={(e) =>
                      setSharePermission(
                        e.target.value === "download" ? "download" : "view"
                      )
                    }
                    className="mt-1.5 w-full rounded-xl border border-[#D6D0C2] bg-white/80 px-3 py-2.5 text-sm text-[#252B27] outline-none focus:border-[#24483B]"
                  >
                    <option value="view">View only</option>
                    <option value="download">View & download</option>
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmittingShare}
                className="w-full rounded-full bg-[#24483B] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#18372C] disabled:opacity-60"
              >
                {isSubmittingShare ? "Sharing..." : "Grant access"}
              </button>
            </form>

            <div className="mt-6 border-t border-[#E7E0D3] pt-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#706E63]">
                Active Shares
              </p>

              {isLoadingShares ? (
                <p className="mt-3 text-xs text-[#777367]">
                  Loading active shares...
                </p>
              ) : shares.length === 0 ? (
                <p className="mt-3 text-xs text-[#777367]">
                  This document is currently private (not shared with anyone).
                </p>
              ) : (
                <ul className="mt-3 max-h-60 space-y-2.5 overflow-y-auto">
                  {shares.map((share) => {
                    const isBusy = busyShareId === share.shareId;
                    const isConfirmingRevoke =
                      confirmRevokeShareId === share.shareId;

                    return (
                      <li
                        key={share.shareId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#EAE4D8] bg-white/80 px-3.5 py-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-[#252B27]">
                            {share.recipientEmail ?? "Verified user"}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <select
                            aria-label={`Permission for ${share.recipientEmail ?? "recipient"}`}
                            disabled={isBusy}
                            value={share.permission}
                            onChange={(e) =>
                              handlePermissionChange(
                                share,
                                e.target.value === "download"
                                  ? "download"
                                  : "view"
                              )
                            }
                            className="rounded-lg border border-[#D6D0C2] bg-[#FAF8F1] px-2.5 py-1 text-xs font-medium text-[#252B27]"
                          >
                            <option value="view">View</option>
                            <option value="download">Download</option>
                          </select>

                          {isConfirmingRevoke ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleRevokeShare(share)}
                                className="rounded-full bg-[#7A2E1B] px-2.5 py-1 text-[11px] font-semibold text-white"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmRevokeShareId(null)}
                                className="px-1.5 text-[11px] text-[#7A2E1B]"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                setConfirmRevokeShareId(share.shareId)
                              }
                              className="rounded-full border border-[#C26D53]/50 px-3 py-1 text-xs font-semibold text-[#7A2E1B] hover:bg-[#FBF0EC]"
                            >
                              Revoke
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      <DocumentViewerModal viewer={viewer} onClose={handleCloseViewer} />
    </div>
  );
}
