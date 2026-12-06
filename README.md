# CodFlow DZ — COD Form Generator for Shopify

An independent web application that builds professional Cash on Delivery (COD) order forms for Algerian Shopify stores. A merchant designs a form, binds it to one Shopify store, picks a product and delivery fees, then exports installation code or a Shopify theme ZIP and installs it manually.

CodFlow DZ never edits a theme through the Shopify API: everything ships as code the merchant pastes or uploads.

## What it does

- **Form builder** — fields, Arabic/French/English copy, display mode (embedded, modal, compact), success screen, quantity rules.
- **Algerian delivery pricing** — all 69 wilayas and their communes, home-delivery and desk-delivery fees, per-wilaya overrides.
- **Offers and coupons** — quantity offers, coupon limits, per-form usage counts.
- **Shopify orders** — the form resolves its product and creates the order with `orderCreate`, tagging it `CodFlow DZ` / `COD`.
- **Export** — a Liquid section, an inline snippet, or a ZIP theme package; all of them carry only the public form id and the worker origin.
- **Multi-store accounts** — a merchant may connect several stores; each form is bound to exactly one store and never falls back to another.

## Requirements

- Node.js 20 or newer, npm.
- A Cloudflare account with Workers and D1 (free plan works).
- A Shopify app (custom app on a development store, or a public app) with the `read_products,write_orders` scopes.

## Quick start (local)

```bash
npm install
cp .dev.vars.example .dev.vars     # then fill the values, or run the generator below
node scripts/dev-secrets.mjs        # writes random local secrets if .dev.vars is empty
npm run db:migrate                  # applies migrations/0001 and 0002 to the local D1
npm run dev                         # http://localhost:3000
```

Two environment layers are used locally:

- `wrangler.jsonc` `vars` — `APP_URL`, `SHOPIFY_API_KEY`, `SHOPIFY_API_VERSION`, `PUBLIC_ALLOWED_ORIGINS`.
- `.dev.vars` — the secrets: `SHOPIFY_API_SECRET`, `TOKEN_ENCRYPTION_KEY`, `SIGNING_SECRET`.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Generates local secrets if missing, builds the embed runtime, starts Vite + the worker |
| `npm run build` | Builds the embed runtime, typechecks both projects, builds the client |
| `npm run typecheck` | `tsc --noEmit` for the app and for the worker |
| `npm test` | Vitest suite (pricing, validation, API, Algeria data, security) |
| `npm run db:migrate` | Apply D1 migrations locally |
| `npm run db:migrate:remote` | Apply D1 migrations to the deployed database |
| `npm run deploy` | Build and `wrangler deploy` |

## Documentation

- [docs/INSTALLATION.md](docs/INSTALLATION.md) — installing an exported form in a Shopify theme.
- [docs/CLOUDFLARE.md](docs/CLOUDFLARE.md) — deploying the worker, D1 and secrets.
- [docs/SHOPIFY.md](docs/SHOPIFY.md) — app setup, scopes, expiring offline tokens, webhooks.
- [docs/API.md](docs/API.md) — the HTTP surface used by the app and by the public form.
- [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) — the failures merchants actually hit.

## Security notes

- Shopify tokens are AES-GCM encrypted in D1; nothing is kept in plain text.
- Offline tokens are requested as **expiring** tokens and refreshed through a lease stored in D1, so two worker isolates never rotate the same refresh token.
- Sessions are HttpOnly cookies signed with `SIGNING_SECRET`; state-changing API calls need a CSRF token.
- The public form API sets CORS only for the app origin, `PUBLIC_ALLOWED_ORIGINS`, and the `*.myshopify.com` domain of a connected store. A public form id is a reference, not an authorisation.

## License

MIT — see [LICENSE](LICENSE).
