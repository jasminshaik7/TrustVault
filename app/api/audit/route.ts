import { NextResponse } from "next/server";
import { requireVerifiedApiUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const { user, errorResponse } = await requireVerifiedApiUser();
  if (errorResponse) {
    return errorResponse;
  }

  const url = new URL(request.url);
  const documentId = url.searchParams.get("documentId")?.trim() ?? "";

  if (documentId && !UUID_REGEX.test(documentId)) {
    return NextResponse.json(
      { error: "Invalid documentId query parameter." },
      { status: 400 }
    );
  }

  // Use the user-scoped server client so PostgreSQL's
  // audit_logs_select_owner_or_own_login RLS policy is enforced directly:
  // - Document events (action <> 'login') are visible ONLY to document owners.
  // - Account login events (action = 'login') are visible ONLY to the actor.
  const supabase = await createClient();

  let query = supabase
    .from("audit_logs")
    .select(
      "seq, id, action, actor_email, document_id, document_owner_id, document_title, target_email, metadata, prev_hash, entry_hash, created_at"
    )
    .order("seq", { ascending: false })
    .limit(200);

  if (documentId) {
    query = query
      .eq("document_id", documentId)
      .eq("document_owner_id", user.id)
      .neq("action", "login");
  }

  const { data, error } = await query;

  if (error) {
    console.error("Failed to fetch audit logs for user:", user.id);
    return NextResponse.json(
      { error: "Unable to load audit logs." },
      { status: 500 }
    );
  }

  const logs = (data ?? []).map((row) => ({
    seq: row.seq,
    id: row.id,
    action: row.action,
    actorEmail: row.actor_email,
    documentId: row.document_id,
    documentTitle: row.document_title,
    targetEmail: row.target_email,
    metadata: row.metadata,
    prevHash: row.prev_hash,
    entryHash: row.entry_hash,
    createdAt: row.created_at,
  }));

  return NextResponse.json({ logs });
}
