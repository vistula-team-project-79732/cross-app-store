// Request routing, validation and the partner (external) API call.
// This file has no Supabase dependency, so it can be unit-tested with an
// in-memory store (see handler_test.ts).

export interface Product {
  id: number;
  name: string;
  description: string;
  price: number;
  category: string;
  updatedAt: string;
}

export interface ProductInput {
  name: string;
  description: string;
  price: number;
  category: string;
}

export interface ProductStore {
  list(): Promise<Product[]>;
  get(id: number): Promise<Product | null>;
  create(input: ProductInput): Promise<Product>;
  update(id: number, input: ProductInput): Promise<Product | null>;
  remove(id: number): Promise<boolean>;
}

export interface HandlerOptions {
  store: ProductStore;
  partnerBaseUrl: string;
  partnerTimeoutMs?: number;
  fetchFn?: typeof fetch;
}

export const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Max-Age": "86400",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" },
  });
}

function noContent(): Response {
  return new Response(null, { status: 204, headers: corsHeaders });
}

function error(status: number, message: string): Response {
  return json({ error: message }, status);
}

// "/functions/v1/api/products/3" or "/api/products/3" -> ["products", "3"]
export function routeSegments(pathname: string): string[] {
  const parts = pathname.split("/").filter(Boolean);
  const apiIndex = parts.indexOf("api");
  return apiIndex >= 0 ? parts.slice(apiIndex + 1) : parts;
}

function parseId(raw: string): number | null {
  if (!/^[1-9]\d{0,15}$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) ? id : null;
}

export type Validation =
  | { ok: true; value: ProductInput }
  | { ok: false; message: string };

export function validateProduct(body: unknown): Validation {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, message: "Request body must be a JSON object" };
  }
  const b = body as Record<string, unknown>;

  if (typeof b.name !== "string" || b.name.trim() === "") {
    return { ok: false, message: "Field 'name' is required" };
  }
  if (b.name.trim().length > 200) {
    return { ok: false, message: "Field 'name' must be at most 200 characters" };
  }
  if (typeof b.price !== "number" || !Number.isFinite(b.price)) {
    return { ok: false, message: "Field 'price' is required and must be a number" };
  }
  if (b.price < 0) {
    return { ok: false, message: "Field 'price' must be >= 0" };
  }
  if (b.price > 99_999_999.99) {
    return { ok: false, message: "Field 'price' is too large" };
  }
  if (b.description !== undefined && b.description !== null && typeof b.description !== "string") {
    return { ok: false, message: "Field 'description' must be a string" };
  }
  if (b.category !== undefined && b.category !== null && typeof b.category !== "string") {
    return { ok: false, message: "Field 'category' must be a string" };
  }
  const description = ((b.description as string | undefined) ?? "").trim();
  const category = ((b.category as string | undefined) ?? "").trim() || "Books";
  if (description.length > 2000) {
    return { ok: false, message: "Field 'description' must be at most 2000 characters" };
  }
  if (category.length > 100) {
    return { ok: false, message: "Field 'category' must be at most 100 characters" };
  }

  return {
    ok: true,
    value: {
      name: b.name.trim(),
      description,
      price: Math.round(b.price * 100) / 100,
      category,
    },
  };
}

async function readJson(req: Request): Promise<{ ok: true; body: unknown } | { ok: false }> {
  try {
    return { ok: true, body: await req.json() };
  } catch {
    return { ok: false };
  }
}

// Calls ONLY the partner's GET /products (never /external, so no loop).
export async function fetchExternal(opts: HandlerOptions): Promise<Response> {
  const fetchFn = opts.fetchFn ?? fetch;
  const url = opts.partnerBaseUrl.replace(/\/+$/, "") + "/products";
  try {
    const res = await fetchFn(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(opts.partnerTimeoutMs ?? 5000),
    });
    if (!res.ok) throw new Error(`Partner answered HTTP ${res.status}`);
    const items = await res.json();
    if (!Array.isArray(items)) throw new Error("Partner did not return an array");
    return json({ available: true, source: opts.partnerBaseUrl, items });
  } catch (e) {
    console.warn("external: partner unavailable:", e instanceof Error ? e.message : e);
    return json({ available: false, items: [] });
  }
}

export async function handleRequest(req: Request, opts: HandlerOptions): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const seg = routeSegments(new URL(req.url).pathname);
  const { store } = opts;

  try {
    if (seg.length === 1 && seg[0] === "external") {
      if (req.method !== "GET") return error(405, "Method not allowed");
      return await fetchExternal(opts);
    }

    if (seg[0] !== "products" || seg.length > 2) {
      return error(404, "Not found");
    }

    // /products
    if (seg.length === 1) {
      if (req.method === "GET") return json(await store.list());
      if (req.method === "POST") {
        const parsed = await readJson(req);
        if (!parsed.ok) return error(400, "Request body must be valid JSON");
        const v = validateProduct(parsed.body);
        if (!v.ok) return error(400, v.message);
        return json(await store.create(v.value), 201);
      }
      return error(405, "Method not allowed");
    }

    // /products/{id}
    const id = parseId(seg[1]);
    if (id === null) return error(404, "Product not found");

    if (req.method === "GET") {
      const p = await store.get(id);
      return p ? json(p) : error(404, "Product not found");
    }
    if (req.method === "PUT") {
      const parsed = await readJson(req);
      if (!parsed.ok) return error(400, "Request body must be valid JSON");
      const v = validateProduct(parsed.body);
      if (!v.ok) return error(400, v.message);
      const p = await store.update(id, v.value);
      return p ? json(p) : error(404, "Product not found");
    }
    if (req.method === "DELETE") {
      return (await store.remove(id)) ? noContent() : error(404, "Product not found");
    }
    return error(405, "Method not allowed");
  } catch (e) {
    console.error("api error:", e);
    return error(500, "Internal server error");
  }
}
