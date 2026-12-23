// Supabase Edge Function "api" - Cross-Application Book Store (79732)
// Deployed with "Verify JWT" OFF so the frontend and the partner's backend
// can call it without a Supabase key.

import { handleRequest } from "./handler.ts";
import { SupabaseStore } from "./store.ts";

// Partner (Sudenaz Cetinkaya, 79730) - can be overridden with a secret.
const DEFAULT_PARTNER_API = "https://lnpelkltujvwxmfanout.supabase.co/functions/v1/api";

// Server-side key injected by Supabase at runtime (never stored in the repo).
// Prefer the legacy service role key; fall back to the new default secret key.
function serverKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    if (keys.default) return keys.default;
  } catch { /* ignore */ }
  throw new Error("No server-side Supabase key available");
}

const store = new SupabaseStore(Deno.env.get("SUPABASE_URL")!, serverKey());
const partnerBaseUrl = Deno.env.get("PARTNER_API_URL") ?? DEFAULT_PARTNER_API;

Deno.serve((req) => handleRequest(req, { store, partnerBaseUrl, partnerTimeoutMs: 5000 }));
