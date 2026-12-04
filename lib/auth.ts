import { cache } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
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
