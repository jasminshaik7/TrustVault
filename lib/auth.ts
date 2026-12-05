import { cache } from "react";
import { redirect } from "next/navigation";
import { connection, NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export const getServerUser = cache(async (): Promise<User | null> => {
  // Defer session lookup (and Supabase's internal Date.now() calls) to request time
  // so Cache Components prerendering does not fail on unstable current-time reads.
  await connection();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return user;
});

export async function requireVerifiedUser(): Promise<User> {
  const user = await getServerUser();

  if (!user) {
    redirect("/login");
  }

  if (!user.email_confirmed_at) {
    redirect("/login?verification_required=1");
  }

  return user;
}

export type VerifiedApiUserResult =
  | { user: User; errorResponse: null }
  | { user: null; errorResponse: NextResponse };

/**
 * Authenticates and verifies the caller inside API Route Handlers using
 * supabase.auth.getUser() (never trusting client-supplied user IDs).
 * Returns 401 when unauthenticated and 403 when email is unverified.
 */
export async function requireVerifiedApiUser(): Promise<VerifiedApiUserResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      user: null,
      errorResponse: NextResponse.json(
        { error: "Authentication required" },
        { status: 401 }
      ),
    };
  }

  if (!user.email_confirmed_at) {
    return {
      user: null,
      errorResponse: NextResponse.json(
        { error: "Email verification required" },
        { status: 403 }
      ),
    };
  }

  return { user, errorResponse: null };
}
