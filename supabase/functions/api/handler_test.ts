// Unit tests: deno test supabase/functions/api/
import { assertEquals } from "jsr:@std/assert@1";
import { handleRequest, type HandlerOptions, type Product, type ProductInput, type ProductStore } from "./handler.ts";

class MemoryStore implements ProductStore {
  private rows: Product[] = [];
  private nextId = 1;
  list() {
    return Promise.resolve(this.rows.map((r) => ({ ...r })));
  }
  get(id: number) {
    const r = this.rows.find((p) => p.id === id);
    return Promise.resolve(r ? { ...r } : null);
  }
  create(input: ProductInput) {
    const p: Product = { id: this.nextId++, ...input, updatedAt: new Date().toISOString() };
    this.rows.push(p);
    return Promise.resolve({ ...p });
  }
  update(id: number, input: ProductInput) {
    const r = this.rows.find((p) => p.id === id);
    if (!r) return Promise.resolve(null);
    Object.assign(r, input, { updatedAt: new Date().toISOString() });
    return Promise.resolve({ ...r });
  }
  remove(id: number) {
    const n = this.rows.length;
    this.rows = this.rows.filter((p) => p.id !== id);
    return Promise.resolve(this.rows.length < n);
  }
}

const BASE = "http://localhost/functions/v1/api";
const PARTNER = "https://partner.example/functions/v1/api";

function setup(fetchFn?: typeof fetch): HandlerOptions {
  return { store: new MemoryStore(), partnerBaseUrl: PARTNER, partnerTimeoutMs: 200, fetchFn };
}

function call(opts: HandlerOptions, method: string, path: string, body?: unknown) {
  return handleRequest(
    new Request(BASE + path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    }),
    opts,
  );
}

const book = { name: "Clean Code", description: "A book about writing readable code", price: 89.9, category: "Books" };

Deno.test("CRUD happy path with contract status codes", async () => {
  const o = setup();
  let r = await call(o, "GET", "/products");
  assertEquals(r.status, 200);
  assertEquals(await r.json(), []);

  r = await call(o, "POST", "/products", book);
  assertEquals(r.status, 201);
  const created = await r.json();
  assertEquals(created.id, 1);
  assertEquals(created.price, 89.9);
  assertEquals(typeof created.updatedAt, "string");

  r = await call(o, "GET", "/products/1");
  assertEquals(r.status, 200);
  assertEquals((await r.json()).name, "Clean Code");

  r = await call(o, "PUT", "/products/1", { ...book, price: 79.5 });
  assertEquals(r.status, 200);
  assertEquals((await r.json()).price, 79.5);

  r = await call(o, "DELETE", "/products/1");
  assertEquals(r.status, 204);
  assertEquals(await r.text(), "");
  assertEquals(r.headers.get("Access-Control-Allow-Origin"), "*");

  r = await call(o, "DELETE", "/products/1");
  assertEquals(r.status, 404);
  await r.body?.cancel();
});

Deno.test("404 for unknown ids and routes", async () => {
  const o = setup();
  for (const [m, p, b] of [
    ["GET", "/products/99", undefined],
    ["GET", "/products/abc", undefined],
    ["PUT", "/products/99", book],
    ["DELETE", "/products/0", undefined],
    ["GET", "/nothing", undefined],
  ] as const) {
    const r = await call(o, m, p, b);
    assertEquals(r.status, 404, `${m} ${p}`);
    await r.body?.cancel();
  }
});

Deno.test("400 for invalid bodies", async () => {
  const o = setup();
  await call(o, "POST", "/products", book);
  const bad: unknown[] = [
    "not json",
    [],
    {},
    { name: "", price: 1 },
    { name: "   ", price: 1 },
    { name: "X" },
    { name: "X", price: -1 },
    { name: "X", price: "10" },
    { name: "X", price: 1, description: 5 },
  ];
  for (const b of bad) {
    for (const [m, p] of [["POST", "/products"], ["PUT", "/products/1"]]) {
      const r = await call(o, m, p, b);
      assertEquals(r.status, 400, `${m} ${JSON.stringify(b)}`);
      await r.body?.cancel();
    }
  }
});

Deno.test("price 0 is allowed and category defaults to Books", async () => {
  const o = setup();
  const r = await call(o, "POST", "/products", { name: "Free e-book", price: 0 });
  assertEquals(r.status, 201);
  const p = await r.json();
  assertEquals(p.price, 0);
  assertEquals(p.category, "Books");
  assertEquals(p.description, "");
});

Deno.test("OPTIONS preflight returns CORS headers", async () => {
  const r = await call(setup(), "OPTIONS", "/products");
  assertEquals(r.status, 200);
  assertEquals(r.headers.get("Access-Control-Allow-Methods"), "GET, POST, PUT, DELETE, OPTIONS");
  await r.body?.cancel();
});

Deno.test("/external returns partner items and calls only /products", async () => {
  const called: string[] = [];
  const fake = ((url: string) => {
    called.push(String(url));
    return Promise.resolve(new Response(JSON.stringify([{ id: 7, name: "Lamp", price: 10 }])));
  }) as unknown as typeof fetch;
  const r = await call(setup(fake), "GET", "/external");
  assertEquals(r.status, 200);
  assertEquals(await r.json(), { available: true, source: PARTNER, items: [{ id: 7, name: "Lamp", price: 10 }] });
  assertEquals(called, [PARTNER + "/products"]);
});

Deno.test("/external returns available:false when partner is down, errors or is slow", async () => {
  const fails: (typeof fetch)[] = [
    (() => Promise.reject(new TypeError("connection refused"))) as unknown as typeof fetch,
    (() => Promise.resolve(new Response("boom", { status: 503 }))) as unknown as typeof fetch,
    (() => Promise.resolve(new Response("{\"not\":\"array\"}"))) as unknown as typeof fetch,
    ((_u: string, init?: RequestInit) =>
      new Promise((_res, rej) => init?.signal?.addEventListener("abort", () => rej(new Error("timeout"))))) as unknown as typeof fetch,
  ];
  for (const f of fails) {
    const r = await call(setup(f), "GET", "/external");
    assertEquals(r.status, 200);
    assertEquals(await r.json(), { available: false, items: [] });
  }
});
