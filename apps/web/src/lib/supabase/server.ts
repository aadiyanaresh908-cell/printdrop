import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return Boolean(
    url &&
      anon &&
      service &&
      !url.includes("YOUR_PROJECT_REF") &&
      url.startsWith("http")
  );
}

/**
 * In production (Vercel / NODE_ENV=production), PrintDrop MUST use Supabase only
 * — never the local file-backed fallback store.
 */
export function isSupabaseRequired(): boolean {
  return process.env.VERCEL === "1" || process.env.NODE_ENV === "production";
}

export function isSupabaseMissingInProd(): boolean {
  return isSupabaseRequired() && !isSupabaseConfigured();
}

export function shouldUseLocalStore(): boolean {
  return !isSupabaseConfigured() && !isSupabaseRequired();
}

let cachedAdmin: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient {
  if (!isSupabaseConfigured()) {
    throw new Error("SUPABASE_NOT_CONFIGURED");
  }
  if (cachedAdmin) return cachedAdmin;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  cachedAdmin = createClient(url, service, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedAdmin;
}

export async function getSupabaseServerAuthClient() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(
          cookiesToSet: Array<{
            name: string;
            value: string;
            options?: Record<string, unknown>;
          }>
        ) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Ignored inside read-only Server Components
          }
        },
      },
    }
  );
}
