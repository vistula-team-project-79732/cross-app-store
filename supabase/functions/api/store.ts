// Data access for the "products" table.
// SupabaseStore uses the service role key that Supabase injects into every
// Edge Function at runtime (SUPABASE_SERVICE_ROLE_KEY). The key is never
// stored in the repository and never reaches the browser.

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import type { Product, ProductInput, ProductStore } from "./handler.ts";

interface ProductRow {
  id: number;
  name: string;
  description: string;
  price: number | string;
  category: string;
  updated_at: string;
}

const COLUMNS = "id, name, description, price, category, updated_at";

function toProduct(r: ProductRow): Product {
  return {
    id: Number(r.id),
    name: r.name,
    description: r.description,
    price: Number(r.price),
    category: r.category,
    updatedAt: new Date(r.updated_at).toISOString().replace(/\.\d{3}Z$/, "Z"),
  };
}

export class SupabaseStore implements ProductStore {
  private db: SupabaseClient;

  constructor(url: string, serviceRoleKey: string) {
    this.db = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  async list(): Promise<Product[]> {
    const { data, error } = await this.db.from("products").select(COLUMNS).order("id");
    if (error) throw error;
    return (data as ProductRow[]).map(toProduct);
  }

  async get(id: number): Promise<Product | null> {
    const { data, error } = await this.db
      .from("products").select(COLUMNS).eq("id", id).maybeSingle();
    if (error) throw error;
    return data ? toProduct(data as ProductRow) : null;
  }

  async create(input: ProductInput): Promise<Product> {
    const { data, error } = await this.db
      .from("products").insert(input).select(COLUMNS).single();
    if (error) throw error;
    return toProduct(data as ProductRow);
  }

  async update(id: number, input: ProductInput): Promise<Product | null> {
    const { data, error } = await this.db
      .from("products").update(input).eq("id", id).select(COLUMNS).maybeSingle();
    if (error) throw error;
    return data ? toProduct(data as ProductRow) : null;
  }

  async remove(id: number): Promise<boolean> {
    const { data, error } = await this.db
      .from("products").delete().eq("id", id).select("id");
    if (error) throw error;
    return (data ?? []).length > 0;
  }
}
