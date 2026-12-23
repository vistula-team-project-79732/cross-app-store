-- Cross-Application Book Store (79732) - database schema
-- Run once in the Supabase SQL Editor of project lfzlxithtkpqsariqdev.
-- Creates ONLY the new "products" table. Existing tables are not touched.

create table if not exists public.products (
  id          bigint generated always as identity primary key,
  name        text          not null check (length(btrim(name)) > 0 and length(name) <= 200),
  description text          not null default '' check (length(description) <= 2000),
  price       numeric(10,2) not null check (price >= 0),
  category    text          not null default 'Books' check (length(category) <= 100),
  updated_at  timestamptz   not null default now()
);

-- Keep updated_at current on every UPDATE.
create or replace function public.products_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists products_set_updated_at on public.products;
create trigger products_set_updated_at
before update on public.products
for each row execute function public.products_set_updated_at();

-- Row Level Security ON and NO policies for anon/authenticated:
-- the table is reachable only through the "api" Edge Function,
-- which uses the service role key injected by Supabase at runtime.
alter table public.products enable row level security;
revoke all on public.products from anon, authenticated;

-- New tables are not exposed to the API roles by default, so grant the
-- service role (used only by the Edge Function) explicit access.
grant select, insert, update, delete on public.products to service_role;
grant usage, select on sequence public.products_id_seq to service_role;

-- Sample data (only inserted when the table is empty).
insert into public.products (name, description, price, category)
select * from (values
  ('Clean Code', 'A book about writing readable code', 89.90, 'Books'),
  ('The Pragmatic Programmer', 'Practical advice for software developers', 99.00, 'Books'),
  ('Designing Data-Intensive Applications', 'Databases, streams and distributed systems explained', 149.50, 'Books'),
  ('Refactoring', 'Improving the design of existing code', 119.99, 'Books'),
  ('Head First Design Patterns', 'A brain-friendly guide to design patterns', 109.00, 'Books')
) as seed(name, description, price, category)
where not exists (select 1 from public.products);
