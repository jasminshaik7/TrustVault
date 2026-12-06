import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

function getSafeNextPath(nextParam: string | null): string {
  if (!nextParam || !nextParam.startsWith("/") || nextParam.startsWith("//")) {
    return "/login";
  }
  return nextParam;
}

async function recordVerifiedCallbackLogin(
  userId: string,
  email: string | undefined,
  lastSignInAt: string | undefined
) {
  if (!email) return;
  try {
    const admin = createAdminClient();

    await admin.rpc("tx_log_login_audit", {
      p_actor_id: userId,
      p_actor_email: email,
      p_metadata: {
        last_sign_in_at: lastSignInAt ?? null,
        source: "email_callback",
      },
    });
  } catch {
    // Do not block authentication redirect if audit logging fails.
  }
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const errorDescription = searchParams.get("error_description");
  const errorCode = searchParams.get("error");
  const nextPath = getSafeNextPath(searchParams.get("next"));

  if (errorDescription || errorCode) {
    const loginUrl = new URL("/login", origin);
    loginUrl.searchParams.set(
      "auth_error",
      errorDescription || "Email verification link is invalid or has expired."
    );
    return NextResponse.redirect(loginUrl);
  }

  const supabase = await createClient();

  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      if (data.user?.email_confirmed_at) {
        await recordVerifiedCallbackLogin(
          data.user.id,
          data.user.email,
          data.user.last_sign_in_at
        );
      }
      const successUrl = new URL(nextPath, origin);
      successUrl.searchParams.set("verified", "1");
      return NextResponse.redirect(successUrl);
    }

    const loginUrl = new URL("/login", origin);
    loginUrl.searchParams.set(
      "auth_error",
      "Email verification failed or the link has already been used. Please sign in or request a new link."
    );
    return NextResponse.redirect(loginUrl);
  }

  if (tokenHash && type) {
    const { data, error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });

    if (!error) {
      if (data.user?.email_confirmed_at) {
        await recordVerifiedCallbackLogin(
          data.user.id,
          data.user.email,
          data.user.last_sign_in_at
        );
      }
      const successUrl = new URL(nextPath, origin);
      successUrl.searchParams.set("verified", "1");
      return NextResponse.redirect(successUrl);
    }

    const loginUrl = new URL("/login", origin);
    loginUrl.searchParams.set(
      "auth_error",
      "Email verification failed or the link has expired. Please request a new link."
    );
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.redirect(new URL("/login", origin));
}
