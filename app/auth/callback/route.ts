import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

function getSafeNextPath(nextParam: string | null): string {
  if (!nextParam || !nextParam.startsWith("/") || nextParam.startsWith("//")) {
    return "/login";
  }
  return nextParam;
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
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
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
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });

    if (!error) {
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
