import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Creates a privileged server-only Supabase admin client using
 * SUPABASE_SERVICE_ROLE_KEY.
 *
 * Security rules:
 * - Never import this module from Client Components or browser code.
 * - Always authenticate the caller first via requireVerifiedApiUser() and
 *   derive actor/owner IDs exclusively from the verified server session.
 */
export function createAdminClient() {
  if (typeof window !== "undefined") {
    throw new Error(
      "createAdminClient() cannot be called in a browser environment."
    );
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl) {
    throw new Error(
      "Missing required server environment variable: NEXT_PUBLIC_SUPABASE_URL"
    );
  }

  if (!serviceRoleKey) {
    throw new Error(
      "Missing required server environment variable: SUPABASE_SERVICE_ROLE_KEY"
    );
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
