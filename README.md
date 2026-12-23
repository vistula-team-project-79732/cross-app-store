# Cross-App Store — Page & Quill Book Store

Practical Assignment – **Cross-Application REST API Integration** (IT Elective IV: Team project)

| | Student | Student ID | Live application | Repository |
|---|---|---|---|---|
| **This app** (book store) | Salih Efe Öztürk | **79732** | https://vistula-team-project-79732.github.io/cross-app-store/ | https://github.com/vistula-team-project-79732/cross-app-store |
| **Partner app** | Sudenaz Çetinkaya | **79730** | https://naz79730.github.io/cross-app-store/ | https://github.com/naz79730/cross-app-store |

## Description

A small online **book store**. The web interface lets you create, read, update and delete books that are stored in this application's own database ("**Our products**"). The same page also shows the products of the partner application ("**External supplier products**"). Those come from the partner's REST API, but the browser never calls the partner directly: our backend calls it and returns the result through our own API.

- Own frontend: plain HTML/CSS/JavaScript, hosted on GitHub Pages
- Own backend / REST API: Supabase Edge Function `api` (Deno, TypeScript)
- Own database: PostgreSQL table `products` in our own Supabase project, Row Level Security enabled, no policies for `anon` — it can only be reached through the Edge Function
- Integration: `GET /external` on our backend → partner `GET /products` (5 s timeout). If the partner is down, local features keep working and the external section shows a warning.

## Architecture

```mermaid
flowchart LR
    subgraph A["App A — Book store (79732)"]
        UA["Frontend<br/>GitHub Pages<br/>vistula-team-project-79732.github.io/cross-app-store"]
        BA["REST API<br/>Supabase Edge Function 'api'<br/>lfzlxithtkpqsariqdev"]
        DA[("PostgreSQL<br/>table products<br/>RLS on")]
        UA -- "HTTPS JSON<br/>/products, /external" --> BA
        BA -- "service role (server side only)" --> DA
    end

    subgraph B["App B — Partner (79730)"]
        UB["Frontend<br/>GitHub Pages<br/>naz79730.github.io/cross-app-store"]
        BB["REST API<br/>Supabase Edge Function 'api'<br/>lnpelkltujvwxmfanout"]
        DB[("PostgreSQL<br/>table products<br/>RLS on")]
        UB -- "HTTPS JSON" --> BB
        BB --> DB
    end

    BA -- "GET /products<br/>(server-to-server, 5 s timeout)" --> BB
    BB -- "GET /products<br/>(server-to-server)" --> BA
```

Rules that the diagram shows:

- Each application has its **own** frontend, backend and database.
- The two applications talk **only** backend-to-backend over the REST API. No browser call to the partner, no access to the partner's database.
- `/external` calls only the partner's `/products` (never the partner's `/external`), so there is no request loop.

## REST API documentation

Base URL: `https://lfzlxithtkpqsariqdev.supabase.co/functions/v1/api`

No API key is needed ("Verify JWT" is off). CORS is open (`Access-Control-Allow-Origin: *`). All bodies are JSON.

### Product object

```json
{
  "id": 1,
  "name": "Clean Code",
  "description": "A book about writing readable code",
  "price": 89.90,
  "category": "Books",
  "updatedAt": "2026-12-22T10:00:00Z"
}
```

| Field | Type | Rules |
|---|---|---|
| `id` | integer | assigned by the server |
| `name` | string | **required**, not empty, max 200 chars |
| `description` | string | optional, default `""`, max 2000 chars |
| `price` | number | **required**, PLN, `>= 0` |
| `category` | string | optional, default `"Books"` |
| `updatedAt` | string (ISO 8601, UTC) | set by the server on every create/update |

### Endpoints

| Method | Path | Success | Errors |
|---|---|---|---|
| GET | `/products` | 200 – array of **our** products only | |
| GET | `/products/{id}` | 200 – one product | 404 |
| POST | `/products` | 201 – created product | 400 |
| PUT | `/products/{id}` | 200 – updated product | 400, 404 |
| DELETE | `/products/{id}` | 204 – empty body | 404 |
| GET | `/external` | 200 – partner products wrapped (see below) | |

Error responses have the form `{"error": "message"}`.

### Examples

**List products**

```bash
curl https://lfzlxithtkpqsariqdev.supabase.co/functions/v1/api/products
```

```json
[
  {"id":1,"name":"Clean Code","description":"A book about writing readable code","price":89.9,"category":"Books","updatedAt":"2026-12-22T10:00:00Z"},
  {"id":2,"name":"The Pragmatic Programmer","description":"Practical advice for software developers","price":99,"category":"Books","updatedAt":"2026-12-22T10:00:00Z"}
]
```

**Get one product**

```bash
curl https://lfzlxithtkpqsariqdev.supabase.co/functions/v1/api/products/1
```

```json
{"id":1,"name":"Clean Code","description":"A book about writing readable code","price":89.9,"category":"Books","updatedAt":"2026-12-22T10:00:00Z"}
```

Unknown id → `404 {"error":"Product not found"}`

**Create a product**

```bash
curl -X POST https://lfzlxithtkpqsariqdev.supabase.co/functions/v1/api/products \
  -H "Content-Type: application/json" \
  -d '{"name":"Domain-Driven Design","description":"Tackling complexity in the heart of software","price":139.00,"category":"Books"}'
```

`201 Created`

```json
{"id":6,"name":"Domain-Driven Design","description":"Tackling complexity in the heart of software","price":139,"category":"Books","updatedAt":"2026-12-22T19:30:00Z"}
```

Missing name or negative price → `400 {"error":"Field 'name' is required"}` / `400 {"error":"Field 'price' must be >= 0"}`

**Update a product**

```bash
curl -X PUT https://lfzlxithtkpqsariqdev.supabase.co/functions/v1/api/products/6 \
  -H "Content-Type: application/json" \
  -d '{"name":"Domain-Driven Design","description":"The blue book","price":129.00,"category":"Books"}'
```

`200 OK`

```json
{"id":6,"name":"Domain-Driven Design","description":"The blue book","price":129,"category":"Books","updatedAt":"2026-12-22T19:31:00Z"}
```

**Delete a product**

```bash
curl -i -X DELETE https://lfzlxithtkpqsariqdev.supabase.co/functions/v1/api/products/6
```

`204 No Content` (empty body). Deleting again → `404`.

**External supplier products** (our backend calls the partner's `GET /products`)

```bash
curl https://lfzlxithtkpqsariqdev.supabase.co/functions/v1/api/external
```

Partner online:

```json
{
  "available": true,
  "source": "https://lnpelkltujvwxmfanout.supabase.co/functions/v1/api",
  "items": [
    {"id":1,"name":"...","description":"...","price":119,"category":"...","updatedAt":"..."}
  ]
}
```

Partner offline, error, or slower than 5 seconds:

```json
{"available": false, "items": []}
```

## Database

`database/schema.sql` creates the table:

| Column | Type | Notes |
|---|---|---|
| `id` | bigint identity | primary key |
| `name` | text | not null, not blank |
| `description` | text | default `''` |
| `price` | numeric(10,2) | not null, `>= 0` |
| `category` | text | default `'Books'` |
| `updated_at` | timestamptz | default `now()`, updated by a trigger |

Row Level Security is **enabled** and there is **no policy** for `anon`/`authenticated`, so the public Supabase REST endpoint returns nothing for this table. Only the Edge Function (which runs with the service role key that Supabase injects at runtime) can read and write it. No key is stored in this repository.

## Project structure

```
index.html, style.css, app.js, config.js   Frontend (GitHub Pages, served from repo root)
supabase/functions/api/index.ts            Edge Function entry point
supabase/functions/api/handler.ts          Routing, validation, /external call
supabase/functions/api/store.ts            Database access (supabase-js)
supabase/functions/api/handler_test.ts     Unit tests (in-memory store, mocked partner)
supabase/config.toml                       verify_jwt = false for the function
database/schema.sql                        Table, trigger, RLS, sample data
docs/screenshots/                          Screenshots used below
```

## Running locally

Requirements: [Deno](https://deno.com/) 2.x, [Supabase CLI](https://supabase.com/docs/guides/cli) (`npx supabase`), and Docker for the local Supabase stack.

```bash
git clone https://github.com/vistula-team-project-79732/cross-app-store.git
cd cross-app-store

# 1. Unit tests (no database needed)
deno test supabase/functions/api/

# 2. Local Supabase (Postgres + Edge Runtime)
npx supabase start
psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -f database/schema.sql
#    (or paste database/schema.sql into the local Studio SQL editor at http://localhost:54323)
npx supabase functions serve api --no-verify-jwt
#    API is now at http://localhost:54321/functions/v1/api

# 3. Frontend (any static server)
python -m http.server 8080
#    open http://localhost:8080/?api=http://localhost:54321/functions/v1/api
```

The `?api=` parameter points the frontend to the local API; without it the frontend uses the production URL from `config.js`.

### Deploying

```bash
npx supabase login
npx supabase functions deploy api --project-ref lfzlxithtkpqsariqdev --no-verify-jwt
```

The function can also be deployed from the Supabase dashboard (Edge Functions → Deploy a new function → Via editor) with the three files `index.ts`, `handler.ts` and `store.ts`; afterwards turn **Verify JWT** off in the function settings.

The database schema is applied once by running `database/schema.sql` in the Supabase SQL Editor. GitHub Pages serves the `main` branch root.

## Test results

All endpoints were tested against the deployed API with curl (status codes match the contract, including 400/404 cases and `/external`). The full output is in [`docs/curl_tests.txt`](docs/curl_tests.txt). Unit tests: `deno test supabase/functions/api/` (7 tests, in-memory store and mocked partner, including timeout and partner-down cases).

## Screenshots

Local and external data on the same page:

![Our products and External supplier products](docs/screenshots/01_local_and_external.png)

Adding / editing a book:

![Add book form](docs/screenshots/02_add_form.png)

Partner API unavailable (outage simulated locally by making `/external` return `{"available": false, "items": []}`) — local products still work, the external section shows a warning:

![Partner unavailable warning](docs/screenshots/03_partner_unavailable.png)
