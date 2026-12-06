import { NextResponse } from "next/server";
import { requireVerifiedApiUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

type ShareRow = {
  id: string;
  document_id: string;
  permission: "view" | "download";
  created_at: string;
  owner_id: string;
};

type DocumentRow = {
  id: string;
  title: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
  updated_at: string;
};

export async function GET() {
  const { user, errorResponse } = await requireVerifiedApiUser();
  if (errorResponse) {
    return errorResponse;
  }

  const admin = createAdminClient();

  const [ownedResult, sharesResult] = await Promise.all([
    admin
      .from("documents")
      .select("id, title, mime_type, size_bytes, created_at, updated_at")
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false }),
    admin
      .from("document_shares")
      .select("id, document_id, permission, created_at, owner_id")
      .eq("recipient_id", user.id)
      .order("created_at", { ascending: false }),
  ]);

  if (ownedResult.error) {
    console.error(
      "Owned documents query failed:",
      ownedResult.error.code ?? "unknown",
      ownedResult.error.message
    );
    return NextResponse.json(
      { error: "Unable to load documents." },
      { status: 500 }
    );
  }

  if (sharesResult.error) {
    console.error(
      "Shared document_shares query failed:",
      sharesResult.error.code ?? "unknown",
      sharesResult.error.message
    );
    return NextResponse.json(
      { error: "Unable to load documents." },
      { status: 500 }
    );
  }

  const owned = (ownedResult.data ?? []).map((doc) => ({
    id: doc.id,
    title: doc.title,
    mimeType: doc.mime_type,
    sizeBytes: doc.size_bytes,
    createdAt: doc.created_at,
    updatedAt: doc.updated_at,
  }));

  const shareRows = (sharesResult.data ?? []) as ShareRow[];
  if (shareRows.length === 0) {
    return NextResponse.json({
      owned,
      sharedWithMe: [],
    });
  }

  const sharedDocIds = Array.from(
    new Set(shareRows.map((row) => row.document_id))
  );
  const ownerIds = Array.from(new Set(shareRows.map((row) => row.owner_id)));

  const [sharedDocsResult, profilesResult] = await Promise.all([
    admin
      .from("documents")
      .select("id, title, mime_type, size_bytes, created_at, updated_at")
      .in("id", sharedDocIds),
    admin.from("profiles").select("id, email").in("id", ownerIds),
  ]);

  if (sharedDocsResult.error) {
    console.error(
      "Shared documents lookup failed:",
      sharedDocsResult.error.code ?? "unknown",
      sharedDocsResult.error.message
    );
    return NextResponse.json(
      { error: "Unable to load shared documents." },
      { status: 500 }
    );
  }

  if (profilesResult.error) {
    console.error(
      "Failed to load owner emails for shared documents:",
      profilesResult.error.code ?? "unknown",
      profilesResult.error.message
    );
    return NextResponse.json(
      { error: "Unable to load shared document details." },
      { status: 500 }
    );
  }

  const docMap = new Map<string, DocumentRow>();
  for (const doc of (sharedDocsResult.data ?? []) as DocumentRow[]) {
    docMap.set(doc.id, doc);
  }

  const ownerEmailMap = new Map<string, string>();
  for (const profile of profilesResult.data ?? []) {
    ownerEmailMap.set(profile.id, profile.email);
  }

  const sharedWithMe = shareRows
    .map((share) => {
      const doc = docMap.get(share.document_id);
      if (!doc) return null;

      return {
        shareId: share.id,
        id: doc.id,
        title: doc.title,
        mimeType: doc.mime_type,
        sizeBytes: doc.size_bytes,
        permission: share.permission,
        sharedAt: share.created_at,
        createdAt: doc.created_at,
        updatedAt: doc.updated_at,
        sharedByEmail: ownerEmailMap.get(share.owner_id) ?? null,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  return NextResponse.json({
    owned,
    sharedWithMe,
  });
}
