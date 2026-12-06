# Deploying CodFlow DZ to Cloudflare

CodFlow DZ runs as one Cloudflare Worker with static assets (`dist/client`), one D1 database, and no other bindings.

## 0. Preflight — replace the placeholders

The repository ships with development placeholders. A deploy succeeds even if you skip this step, and then fails at runtime, so check all four first:

| Where | Placeholder | Replace with |
| --- | --- | --- |
| `wrangler.jsonc` → `d1_databases[0].database_id` | `00000000-0000-4000-8000-000000000000` | the id printed by `npm run db:create` (step 1) |
| `wrangler.jsonc` → `vars.APP_URL` | `http://localhost:3000` | the deployed origin |
| `wrangler.jsonc` → `vars.SHOPIFY_API_KEY` | `dev_shopify_api_key` | your Shopify app client id |
| `.dev.vars` / `wrangler secret` | empty | the three secrets in step 2 |

Confirm nothing is left over before deploying:

```bash
rg -n "00000000-0000-4000|localhost:3000|dev_shopify_api_key" wrangler.jsonc
```

No output means the config is ready. This is the only automated check available without an account — it proves the config, not the deployment.

If `SIGNING_SECRET` and `TOKEN_ENCRYPTION_KEY` are missing on a non-local host, the Worker refuses every request with a "Server is not configured" error instead of falling back to the development keys (`src/worker/env.ts:65`), so a half-configured deploy fails loudly rather than issuing forgeable sessions.

## 1. Database

```bash
npm run db:create
```

Wrangler prints a `database_id`. Replace the placeholder in `wrangler.jsonc`:

```jsonc
"d1_databases": [
  { "binding": "DB", "database_name": "codflow-dz",
    "database_id": "<the id wrangler printed>", "migrations_dir": "migrations" }
]
```

Then apply the schema:

```bash
npm run db:migrate:remote
```

`migrations/0001_init.sql` creates the tables, `migrations/0002_token_lifecycle.sql` adds the expiring-token columns (`refresh_token_expires_at`, `refresh_lock`). Both must be applied before the first deploy.

## 2. Variables and secrets

Public configuration lives in `wrangler.jsonc` → `vars`:

| Name | Value |
| --- | --- |
| `APP_URL` | The deployed origin, e.g. `https://codflow-dz.<account>.workers.dev` |
| `SHOPIFY_API_KEY` | The Shopify app client id |
| `SHOPIFY_API_VERSION` | Admin GraphQL version, e.g. `2026-10` |
| `PUBLIC_ALLOWED_ORIGINS` | Optional comma-separated custom storefront origins |

Secrets are never committed:

```bash
wrangler secret put SHOPIFY_API_SECRET
wrangler secret put TOKEN_ENCRYPTION_KEY   # base64 of 32 random bytes
wrangler secret put SIGNING_SECRET         # random hex
```

Generate values with `openssl rand -base64 32` and `openssl rand -hex 32`. Rotating `TOKEN_ENCRYPTION_KEY` invalidates every stored Shopify token: merchants have to reconnect their stores.

## 3. Deploy

```bash
npm run deploy
```

This builds the embed runtime, typechecks, builds the client and runs `wrangler deploy`. The worker serves the SPA from the assets binding and routes `/api/*`, `/auth/*` and `/webhooks/*` through Hono first (`run_worker_first`).

## 4. Local worker with the real D1 schema

```bash
npm run db:migrate   # --local, writes .wrangler/state
npm run dev
```

`npm run dev` generates `.dev.vars` with random secrets when the file is missing or blank, so a fresh clone can sign up and create forms without any Shopify credentials.

## 5. Custom domains

1. Add the domain in the Cloudflare dashboard to the worker.
2. Set `APP_URL` to that origin and redeploy.
3. Update the Shopify app's *App URL* and *Allowed redirection URL* to `https://<domain>/auth/shopify/callback`.

## 6. Health check

```bash
curl -s https://<deployed-origin>/api/health
# {"ok":true,"service":"codflow-dz","version":"2026-10"}
```

Healthy means the worker, the assets binding and the env vars are in place. It does not prove that Shopify credentials work — that requires a real store connection.
