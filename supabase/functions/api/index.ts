// Supabase Edge Function "api" - Cross-Application Book Store (79732)
// Deployed with "Verify JWT" OFF so the frontend and the partner's backend
// can call it without a Supabase key.

import { handleRequest } from "./handler.ts";
import { SupabaseStore } from "./store.ts";

// Partner (Sudenaz Cetinkaya, 79730) - can be overridden with a secret.
const DEFAULT_PARTNER_API = "https://lnpelkltujvwxmfanout.supabase.co/functions/v1/api";

const store = new SupabaseStore(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);
const partnerBaseUrl = Deno.env.get("PARTNER_API_URL") ?? DEFAULT_PARTNER_API;

Deno.serve((req) => handleRequest(req, { store, partnerBaseUrl, partnerTimeoutMs: 5000 }));
