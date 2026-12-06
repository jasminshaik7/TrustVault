import { NextResponse } from "next/server";
import { requireVerifiedApiUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_TITLE_LENGTH = 255;

const ALLOWED_FORMATS: Record<
  string,
  { extensions: readonly string[]; canonicalExtension: string }
> = {
  "application/pdf": {
    extensions: [".pdf"],
    canonicalExtension: ".pdf",
  },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": {
    extensions: [".docx"],
    canonicalExtension: ".docx",
  },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": {
    extensions: [".xlsx"],
    canonicalExtension: ".xlsx",
  },
  "text/plain": {
    extensions: [".txt"],
    canonicalExtension: ".txt",
  },
  "image/png": {
    extensions: [".png"],
    canonicalExtension: ".png",
  },
  "image/jpeg": {
    extensions: [".jpg", ".jpeg"],
    canonicalExtension: ".jpg",
  },
};

function getFileExtension(filename: string): string {
  const trimmed = filename.trim().toLowerCase();
  const lastDot = trimmed.lastIndexOf(".");
  if (lastDot <= 0 || lastDot === trimmed.length - 1) {
    return "";
  }
  return trimmed.slice(lastDot);
}

function sanitizeTitle(rawTitle: string, fallbackName: string): string {
  const candidate = rawTitle.trim() || fallbackName.trim();
  // Strip control characters and path separators from display title.
  const cleaned = candidate.replace(/[\u0000-\u001f\u007f/\\]+/g, " ").trim();
  return cleaned.slice(0, MAX_TITLE_LENGTH);
}

export async function POST(request: Request) {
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

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Invalid multipart form data." },
      { status: 400 }
    );
  }

  const fileEntry = formData.get("file");
  if (!(fileEntry instanceof File)) {
    return NextResponse.json(
      { error: "A single file field named 'file' is required." },
      { status: 400 }
    );
  }

  if (fileEntry.size <= 0) {
    return NextResponse.json(
      { error: "Uploaded file cannot be empty." },
      { status: 400 }
    );
  }

  if (fileEntry.size > MAX_FILE_SIZE_BYTES) {
    return NextResponse.json(
      { error: "File exceeds the 10 MB maximum size limit." },
      { status: 413 }
    );
  }

  const normalizedMime = fileEntry.type.split(";")[0].trim().toLowerCase();
  const formatRule = ALLOWED_FORMATS[normalizedMime];
  const fileExtension = getFileExtension(fileEntry.name);

  if (!formatRule) {
    return NextResponse.json(
      {
        error:
          "Unsupported file type. Allowed formats: PDF, DOCX, XLSX, TXT, PNG, and JPEG.",
      },
      { status: 415 }
    );
  }

  if (!fileExtension || !formatRule.extensions.includes(fileExtension)) {
    return NextResponse.json(
      {
        error:
          "File extension does not match the declared file MIME type.",
      },
      { status: 400 }
    );
  }

  const rawTitleEntry = formData.get("title");
  const rawTitle = typeof rawTitleEntry === "string" ? rawTitleEntry : "";
  const title = sanitizeTitle(rawTitle, fileEntry.name);

  if (!title) {
    return NextResponse.json(
      { error: "A valid document title is required." },
      { status: 400 }
    );
  }

  const docId = crypto.randomUUID();
  const safeStorageFilename = `${docId}${formatRule.canonicalExtension}`;
  const storagePath = `${user.id}/${docId}/${safeStorageFilename}`;

  let fileBuffer: Buffer;
  try {
    fileBuffer = Buffer.from(await fileEntry.arrayBuffer());
  } catch {
    return NextResponse.json(
      { error: "Failed to read uploaded file contents." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();

  const { error: uploadError } = await admin.storage
    .from("documents")
    .upload(storagePath, fileBuffer, {
      contentType: normalizedMime,
      upsert: false,
    });

  if (uploadError) {
    console.error("Storage upload failed for document:", docId, uploadError.message);
    return NextResponse.json(
      { error: "Failed to store uploaded file." },
      { status: 500 }
    );
  }

  const { error: dbError } = await admin.rpc("tx_create_document_with_audit", {
    p_doc_id: docId,
    p_owner_id: user.id,
    p_owner_email: user.email,
    p_title: title,
    p_storage_path: storagePath,
    p_mime_type: normalizedMime,
    p_size_bytes: fileEntry.size,
  });

  if (dbError) {
    console.error("Database transaction failed for document:", docId, dbError.message);

    const { error: cleanupError } = await admin.storage
      .from("documents")
      .remove([storagePath]);

    if (cleanupError) {
      console.error(
        "CRITICAL: Compensating Storage cleanup failed after DB error for document:",
        docId,
        cleanupError.message
      );
      return NextResponse.json(
        {
          error:
            "Failed to record document metadata, and storage cleanup failed.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { error: "Failed to save document metadata." },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      document: {
        id: docId,
        title,
        mimeType: normalizedMime,
        sizeBytes: fileEntry.size,
      },
    },
    { status: 201 }
  );
}
