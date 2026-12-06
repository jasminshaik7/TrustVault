import { NextResponse } from "next/server";
import { requireVerifiedApiUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST() {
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

  const admin = createAdminClient();

  // Deduplication is enforced atomically inside tx_log_login_audit using a
  // per-actor transaction-scoped advisory lock and Supabase's last_sign_in_at.
  const { data: auditId, error } = await admin.rpc("tx_log_login_audit", {
    p_actor_id: user.id,
    p_actor_email: user.email,
    p_metadata: {
      last_sign_in_at: user.last_sign_in_at ?? null,
      source: "password_login",
    },
  });

  if (error) {
    console.error("Failed to record login audit event for user:", user.id);
    return NextResponse.json(
      { error: "Unable to record login event." },
      { status: 500 }
    );
  }

  return NextResponse.json({ recorded: true, auditId });
}
