import { NextResponse } from "next/server";
import { requireVerifiedApiUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isValidPermission(value: unknown): value is "view" | "download" {
  return value === "view" || value === "download";
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { user, errorResponse } = await requireVerifiedApiUser();
  if (errorResponse) {
    return errorResponse;
  }

  const { id: docId } = await context.params;
  if (!docId || !UUID_REGEX.test(docId)) {
    return NextResponse.json({ error: "Invalid document ID." }, { status: 400 });
  }

  const admin = createAdminClient();

  const { data: doc, error: docError } = await admin
    .from("documents")
    .select("id, owner_id")
    .eq("id", docId)
    .eq("owner_id", user.id)
    .maybeSingle();

  if (docError) {
    console.error("Failed to verify document ownership for shares:", docId);
    return NextResponse.json(
      { error: "Unable to load document shares." },
      { status: 500 }
    );
  }

  if (!doc) {
    return NextResponse.json(
      { error: "Document not found or access denied." },
      { status: 404 }
    );
  }

  const { data: shares, error: sharesError } = await admin
    .from("document_shares")
    .select("id, recipient_id, permission, created_at, updated_at")
    .eq("document_id", docId)
    .eq("owner_id", user.id)
    .order("created_at", { ascending: false });

  if (sharesError) {
    console.error("Failed to query document shares for:", docId);
    return NextResponse.json(
      { error: "Unable to load document shares." },
      { status: 500 }
    );
  }

  const recipientIds = Array.from(
    new Set((shares ?? []).map((s) => s.recipient_id))
  );
  const emailMap = new Map<string, string>();

  if (recipientIds.length > 0) {
    const { data: profiles } = await admin
      .from("profiles")
      .select("id, email")
      .in("id", recipientIds);

    for (const p of profiles ?? []) {
      emailMap.set(p.id, p.email);
    }
  }

  return NextResponse.json({
    shares: (shares ?? []).map((share) => ({
      shareId: share.id,
      recipientEmail: emailMap.get(share.recipient_id) ?? null,
      permission: share.permission,
      createdAt: share.created_at,
      updatedAt: share.updated_at,
    })),
  });
}

export async function POST(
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
    return NextResponse.json({ error: "Invalid document ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const rawEmail =
    typeof body === "object" && body !== null && "recipientEmail" in body
      ? String((body as { recipientEmail: unknown }).recipientEmail ?? "")
      : "";
  const recipientEmail = rawEmail.trim().toLowerCase();
  const permission =
    typeof body === "object" && body !== null && "permission" in body
      ? (body as { permission: unknown }).permission
      : undefined;

  if (!recipientEmail || !EMAIL_REGEX.test(recipientEmail)) {
    return NextResponse.json(
      { error: "Please provide a valid recipient email address." },
      { status: 400 }
    );
  }

  if (!isValidPermission(permission)) {
    return NextResponse.json(
      { error: "Permission must be 'view' or 'download'." },
      { status: 400 }
    );
  }

  if (recipientEmail === user.email.trim().toLowerCase()) {
    return NextResponse.json(
      { error: "You cannot share a document with yourself." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();

  // Confirm caller owns the document before resolving recipient or mutating.
  const { data: doc, error: docError } = await admin
    .from("documents")
    .select("id, owner_id")
    .eq("id", docId)
    .eq("owner_id", user.id)
    .maybeSingle();

  if (docError) {
    console.error("Failed to verify document ownership:", docId);
    return NextResponse.json(
      { error: "Unable to process share request." },
      { status: 500 }
    );
  }

  if (!doc) {
    return NextResponse.json(
      { error: "Document not found or you do not have permission to share it." },
      { status: 403 }
    );
  }

  // Resolve only an existing, email-confirmed recipient account.
  const { data: recipientId, error: lookupError } = await admin.rpc(
    "find_verified_user_by_email",
    { target_email: recipientEmail }
  );

  if (lookupError) {
    console.error("Recipient lookup failed for document:", docId);
    return NextResponse.json(
      { error: "Unable to verify recipient account." },
      { status: 500 }
    );
  }

  if (!recipientId || typeof recipientId !== "string") {
    return NextResponse.json(
      {
        error:
          "No verified TrustVault user was found with that email address.",
      },
      { status: 404 }
    );
  }

  if (recipientId === user.id) {
    return NextResponse.json(
      { error: "You cannot share a document with yourself." },
      { status: 400 }
    );
  }

  const { data: shareRows, error: shareError } = await admin.rpc(
    "tx_upsert_share_with_audit",
    {
      p_doc_id: docId,
      p_owner_id: user.id,
      p_owner_email: user.email,
      p_recipient_id: recipientId,
      p_recipient_email: recipientEmail,
      p_permission: permission,
    }
  );

  if (shareError) {
    console.error("Share upsert transaction failed for document:", docId);
    return NextResponse.json(
      { error: "Failed to share document." },
      { status: 500 }
    );
  }

  const result = Array.isArray(shareRows) ? shareRows[0] : shareRows;

  return NextResponse.json(
    {
      share: {
        shareId: result?.share_id ?? null,
        documentId: docId,
        recipientEmail,
        permission,
        auditAction: result?.audit_action ?? "share",
      },
    },
    { status: result?.audit_action === "permission_updated" ? 200 : 201 }
  );
}

export async function PATCH(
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
    return NextResponse.json({ error: "Invalid document ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const shareId =
    typeof body === "object" && body !== null && "shareId" in body
      ? String((body as { shareId: unknown }).shareId ?? "").trim()
      : "";
  const rawRecipientEmail =
    typeof body === "object" && body !== null && "recipientEmail" in body
      ? String((body as { recipientEmail: unknown }).recipientEmail ?? "")
      : "";
  const recipientEmailInput = rawRecipientEmail.trim().toLowerCase();
  const permission =
    typeof body === "object" && body !== null && "permission" in body
      ? (body as { permission: unknown }).permission
      : undefined;

  if (!isValidPermission(permission)) {
    return NextResponse.json(
      { error: "Permission must be 'view' or 'download'." },
      { status: 400 }
    );
  }

  if (!shareId && !recipientEmailInput) {
    return NextResponse.json(
      { error: "Either 'shareId' or 'recipientEmail' is required." },
      { status: 400 }
    );
  }

  if (shareId && !UUID_REGEX.test(shareId)) {
    return NextResponse.json({ error: "Invalid share ID." }, { status: 400 });
  }

  if (recipientEmailInput && !EMAIL_REGEX.test(recipientEmailInput)) {
    return NextResponse.json(
      { error: "Invalid recipient email address." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();

  // Verify document ownership BEFORE any share or recipient email lookup.
  const { data: doc, error: docError } = await admin
    .from("documents")
    .select("id, owner_id")
    .eq("id", docId)
    .eq("owner_id", user.id)
    .maybeSingle();

  if (docError) {
    console.error("Failed to verify document ownership:", docId);
    return NextResponse.json(
      { error: "Unable to update share permission." },
      { status: 500 }
    );
  }

  if (!doc) {
    return NextResponse.json(
      { error: "Document not found or you do not have permission to modify shares." },
      { status: 403 }
    );
  }

  let targetRecipientId: string | null = null;
  let targetRecipientEmail: string | null = null;

  if (shareId) {
    const { data: existingShare, error: shareLookupError } = await admin
      .from("document_shares")
      .select("id, recipient_id")
      .eq("id", shareId)
      .eq("document_id", docId)
      .eq("owner_id", user.id)
      .maybeSingle();

    if (shareLookupError) {
      console.error("Failed to look up share for permission update:", docId);
      return NextResponse.json(
        { error: "Unable to update share permission." },
        { status: 500 }
      );
    }

    if (!existingShare) {
      return NextResponse.json(
        { error: "Share not found or you do not have permission to modify it." },
        { status: 404 }
      );
    }

    targetRecipientId = existingShare.recipient_id;

    const { data: profile } = await admin
      .from("profiles")
      .select("email")
      .eq("id", existingShare.recipient_id)
      .maybeSingle();

    targetRecipientEmail = profile?.email ?? recipientEmailInput;
  } else {
    const { data: resolvedId, error: lookupError } = await admin.rpc(
      "find_verified_user_by_email",
      { target_email: recipientEmailInput }
    );

    if (lookupError || !resolvedId || typeof resolvedId !== "string") {
      return NextResponse.json(
        { error: "Active share for that verified recipient was not found." },
        { status: 404 }
      );
    }

    const { data: existingShare } = await admin
      .from("document_shares")
      .select("id")
      .eq("document_id", docId)
      .eq("owner_id", user.id)
      .eq("recipient_id", resolvedId)
      .maybeSingle();

    if (!existingShare) {
      return NextResponse.json(
        { error: "Share not found or you do not have permission to modify it." },
        { status: 404 }
      );
    }

    targetRecipientId = resolvedId;
    targetRecipientEmail = recipientEmailInput;
  }

  if (!targetRecipientId || !targetRecipientEmail) {
    return NextResponse.json(
      { error: "Unable to resolve share recipient." },
      { status: 400 }
    );
  }

  const { data: updatedRows, error: updateError } = await admin.rpc(
    "tx_upsert_share_with_audit",
    {
      p_doc_id: docId,
      p_owner_id: user.id,
      p_owner_email: user.email,
      p_recipient_id: targetRecipientId,
      p_recipient_email: targetRecipientEmail,
      p_permission: permission,
    }
  );

  if (updateError) {
    console.error("Share permission update failed for document:", docId);
    return NextResponse.json(
      { error: "Failed to update share permission." },
      { status: 500 }
    );
  }

  const result = Array.isArray(updatedRows) ? updatedRows[0] : updatedRows;

  return NextResponse.json({
    share: {
      shareId: result?.share_id ?? shareId,
      documentId: docId,
      recipientEmail: targetRecipientEmail,
      permission,
      auditAction: result?.audit_action ?? "permission_updated",
    },
  });
}

export async function DELETE(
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
    return NextResponse.json({ error: "Invalid document ID." }, { status: 400 });
  }

  const url = new URL(request.url);
  let shareId = url.searchParams.get("shareId")?.trim() ?? "";
  let recipientEmail =
    url.searchParams.get("recipientEmail")?.trim().toLowerCase() ?? "";

  if (!shareId && !recipientEmail) {
    try {
      const body = (await request.json()) as {
        shareId?: unknown;
        recipientEmail?: unknown;
      };
      if (typeof body?.shareId === "string") {
        shareId = body.shareId.trim();
      }
      if (typeof body?.recipientEmail === "string") {
        recipientEmail = body.recipientEmail.trim().toLowerCase();
      }
    } catch {
      // No JSON body provided; query parameters were checked above.
    }
  }

  if (!shareId && !recipientEmail) {
    return NextResponse.json(
      { error: "Either 'shareId' or 'recipientEmail' is required to revoke access." },
      { status: 400 }
    );
  }

  if (shareId && !UUID_REGEX.test(shareId)) {
    return NextResponse.json({ error: "Invalid share ID." }, { status: 400 });
  }

  const admin = createAdminClient();

  // Verify document ownership BEFORE any share or recipient email lookup.
  const { data: doc, error: docError } = await admin
    .from("documents")
    .select("id, owner_id")
    .eq("id", docId)
    .eq("owner_id", user.id)
    .maybeSingle();

  if (docError) {
    console.error("Failed to verify document ownership:", docId);
    return NextResponse.json(
      { error: "Unable to revoke share." },
      { status: 500 }
    );
  }

  if (!doc) {
    return NextResponse.json(
      { error: "Document not found or you do not have permission to revoke shares." },
      { status: 403 }
    );
  }

  let targetRecipientId: string | null = null;

  if (shareId) {
    const { data: shareRow, error: shareLookupError } = await admin
      .from("document_shares")
      .select("id, recipient_id")
      .eq("id", shareId)
      .eq("document_id", docId)
      .eq("owner_id", user.id)
      .maybeSingle();

    if (shareLookupError) {
      console.error("Failed to verify share for revocation:", docId);
      return NextResponse.json(
        { error: "Unable to revoke share." },
        { status: 500 }
      );
    }

    if (!shareRow) {
      return NextResponse.json(
        { error: "Share not found or you do not have permission to revoke it." },
        { status: 404 }
      );
    }

    targetRecipientId = shareRow.recipient_id;
  } else {
    if (!EMAIL_REGEX.test(recipientEmail)) {
      return NextResponse.json(
        { error: "Invalid recipient email address." },
        { status: 400 }
      );
    }

    const { data: resolvedId } = await admin.rpc("find_verified_user_by_email", {
      target_email: recipientEmail,
    });

    if (typeof resolvedId === "string") {
      targetRecipientId = resolvedId;
    }
  }

  if (!targetRecipientId) {
    return NextResponse.json(
      { error: "Share not found." },
      { status: 404 }
    );
  }

  const { data: revoked, error: revokeError } = await admin.rpc(
    "tx_revoke_share_with_audit",
    {
      p_doc_id: docId,
      p_owner_id: user.id,
      p_owner_email: user.email,
      p_recipient_id: targetRecipientId,
    }
  );

  if (revokeError) {
    const msg = revokeError.message.toLowerCase();
    if (msg.includes("not found") || msg.includes("not the owner")) {
      return NextResponse.json(
        { error: "Document not found or you do not have permission to revoke shares." },
        { status: 403 }
      );
    }
    console.error("Share revocation failed for document:", docId);
    return NextResponse.json(
      { error: "Failed to revoke share." },
      { status: 500 }
    );
  }

  if (!revoked) {
    return NextResponse.json(
      { error: "Active share not found." },
      { status: 404 }
    );
  }

  return NextResponse.json({
    revoked: true,
    documentId: docId,
  });
}
