import { NextResponse } from "next/server";
import { requireVerifiedApiUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function DELETE(
  _request: Request,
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

  const admin = createAdminClient();

  // Atomically verify ownership, delete document metadata (and cascade shares),
  // log the 'delete' audit event, and return the storage_path for cleanup.
  const { data: storagePath, error: deleteError } = await admin.rpc(
    "tx_delete_document_with_audit",
    {
      p_doc_id: docId,
      p_actor_id: user.id,
      p_actor_email: user.email,
    }
  );

  if (deleteError) {
    const msg = deleteError.message.toLowerCase();
    if (msg.includes("not found") || msg.includes("not the owner")) {
      return NextResponse.json(
        { error: "Document not found or you do not have permission to delete it." },
        { status: 403 }
      );
    }

    console.error("Document deletion failed for:", docId);
    return NextResponse.json(
      { error: "Failed to delete document." },
      { status: 500 }
    );
  }

  if (typeof storagePath === "string" && storagePath.length > 0) {
    const { error: storageError } = await admin.storage
      .from("documents")
      .remove([storagePath]);

    if (storageError) {
      console.error(
        "WARNING: Document metadata deleted and audited, but Storage cleanup failed for document:",
        docId
      );
      return NextResponse.json(
        {
          deleted: true,
          id: docId,
          storageCleanupPending: true,
          message:
            "Document access and metadata were removed, but file storage cleanup requires retry.",
        },
        { status: 200 }
      );
    }
  }

  return NextResponse.json({
    deleted: true,
    id: docId,
    storageCleanupPending: false,
  });
}
