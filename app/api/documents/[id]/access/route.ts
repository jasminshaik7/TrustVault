import { NextResponse } from "next/server";
import { requireVerifiedApiUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SAFE_INLINE_MIME_TYPES = new Set<string>([
  "application/pdf",
  "text/plain",
  "image/png",
  "image/jpeg",
]);

const MIME_TO_EXTENSION: Record<string, string> = {
  "application/pdf": ".pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    ".docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
  "text/plain": ".txt",
  "image/png": ".png",
  "image/jpeg": ".jpg",
};

function buildSafeFilename(title: string, mimeType: string): string {
  const cleaned = title
    .replace(/[\u0000-\u001f\u007f"\\/;]+/g, "_")
    .trim()
    .slice(0, 180);
  const base = cleaned || "document";
  const ext = MIME_TO_EXTENSION[mimeType] ?? "";
  if (ext && !base.toLowerCase().endsWith(ext)) {
    return `${base}${ext}`;
  }
  return base;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { user, errorResponse } = await requireVerifiedApiUser();
  if (errorResponse) {
    return errorResponse;
  }

  if (!user.email) {
    return NextResponse.json(
      { error: "Authenticated account is missing an email address." },
      { status: 400 }
    );
  }

  const { id: docId } = await context.params;
  if (!docId || !UUID_REGEX.test(docId)) {
    return NextResponse.json(
      { error: "Invalid document ID." },
      { status: 400 }
    );
  }

  const url = new URL(request.url);
  const intent = url.searchParams.get("intent");
  if (intent !== "view" && intent !== "download") {
    return NextResponse.json(
      { error: "Query parameter 'intent' must be 'view' or 'download'." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();

  // Always authorize and log on every request before touching Storage.
  const { data: authRows, error: authError } = await admin.rpc(
    "tx_authorize_and_log_document_access",
    {
      p_doc_id: docId,
      p_actor_id: user.id,
      p_actor_email: user.email,
      p_intent: intent,
    }
  );

  if (authError) {
    const msg = authError.message.toLowerCase();
    if (msg.includes("document not found")) {
      return NextResponse.json(
        { error: "Document not found." },
        { status: 404 }
      );
    }
    if (msg.includes("access denied")) {
      return NextResponse.json(
        { error: "You do not have permission to access this document." },
        { status: 403 }
      );
    }

    console.error("Document access authorization failed for:", docId);
    return NextResponse.json(
      { error: "Unable to authorize document access." },
      { status: 500 }
    );
  }

  const authorizedDoc = Array.isArray(authRows) ? authRows[0] : authRows;
  if (!authorizedDoc || !authorizedDoc.storage_path || !authorizedDoc.mime_type) {
    return NextResponse.json(
      { error: "Document not found." },
      { status: 404 }
    );
  }

  const mimeType = String(authorizedDoc.mime_type).toLowerCase();

  // For inline viewing, only serve formats safe for inline browser rendering.
  if (intent === "view" && !SAFE_INLINE_MIME_TYPES.has(mimeType)) {
    return NextResponse.json(
      {
        error:
          "Inline viewing is only supported for PDF, TXT, PNG, and JPEG files.",
      },
      { status: 415 }
    );
  }

  const { data: fileBlob, error: downloadError } = await admin.storage
    .from("documents")
    .download(authorizedDoc.storage_path);

  if (downloadError || !fileBlob) {
    console.error("Private Storage retrieval failed for document:", docId);
    return NextResponse.json(
      { error: "Unable to retrieve document file." },
      { status: 500 }
    );
  }

  const safeFilename = buildSafeFilename(
    String(authorizedDoc.title ?? "document"),
    mimeType
  );
  const dispositionType = intent === "download" ? "attachment" : "inline";
  const contentType =
    mimeType === "text/plain" ? "text/plain; charset=utf-8" : mimeType;

  return new NextResponse(fileBlob.stream(), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `${dispositionType}; filename="${safeFilename}"; filename*=UTF-8''${encodeURIComponent(safeFilename)}`,
      "Content-Length": String(fileBlob.size),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
