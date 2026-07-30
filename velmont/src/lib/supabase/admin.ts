import "server-only";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

/**
 * Privileged Supabase client using the service role key. This bypasses Row
 * Level Security entirely, so it must NEVER be imported into any file that
 * can end up in a Client Component bundle — the `server-only` import above
 * makes that a build-time error if it happens by accident.
 *
 * Use this only for:
 *  - Checkout / order creation (needs to write orders regardless of RLS)
 *  - Webhook handlers (Stripe, etc.)
 *  - Admin dashboard mutations, after verifying the caller's role manually
 */
export function createAdminClient() {
  return createSupabaseClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: { autoRefreshToken: false, persistSession: false },
    },
  );
}
