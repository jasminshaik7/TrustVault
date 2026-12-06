"use client";

import { useEffect } from "react";

export type ViewerState = {
  title: string;
  mimeType: string;
  objectUrl: string;
  textContent?: string;
};

type DocumentViewerModalProps = {
  viewer: ViewerState | null;
  onClose: () => void;
};

export function DocumentViewerModal({
  viewer,
  onClose,
}: DocumentViewerModalProps) {
  useEffect(() => {
    if (!viewer) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [viewer, onClose]);

  if (!viewer) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#252B27]/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Viewing ${viewer.title}`}
    >
      <div className="flex h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-[1.5rem] border border-[#DCD7CA] bg-[#FAF8F1] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E7E0D3] px-6 py-4">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#9B6949]">
              Secure Server Stream
            </p>
            <h3 className="truncate font-serif text-xl text-[#252B27]">
              {viewer.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-[#C9C2B4] px-4 py-1.5 text-xs font-semibold text-[#3F4D41] transition hover:bg-[#EAE6DA]"
          >
            Close ✕
          </button>
        </div>

        <div className="flex-1 overflow-auto bg-[#F3EFE5] p-4">
          {viewer.mimeType === "application/pdf" && (
            <iframe
              src={viewer.objectUrl}
              title={viewer.title}
              className="h-full w-full rounded-xl border border-[#DCD7CA] bg-white"
            />
          )}

          {(viewer.mimeType === "image/png" ||
            viewer.mimeType === "image/jpeg") && (
            <div className="flex h-full items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={viewer.objectUrl}
                alt={viewer.title}
                className="max-h-full max-w-full rounded-xl border border-[#DCD7CA] object-contain shadow-sm"
              />
            </div>
          )}

          {viewer.mimeType === "text/plain" && (
            <pre className="h-full overflow-auto whitespace-pre-wrap rounded-xl border border-[#DCD7CA] bg-white p-6 font-mono text-xs leading-6 text-[#252B27]">
              {viewer.textContent ?? ""}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
