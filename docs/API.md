# HTTP API

All responses are JSON. Authenticated routes need the session cookie plus the `X-CSRF-Token` header on `POST`, `PUT` and `DELETE`.

## Auth — `/api/auth`

| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| GET | `/me` | — | `{ user, csrf, shop, shops }`; `401` when signed out |
| POST | `/signup` | `{ email, password }` | Creates the account and a session |
| POST | `/login` | `{ email, password }` | Rate limited |
| POST | `/logout` | — | Clears the session |

`shops` is the list of connected stores; `shop` is the first one, kept for older clients. A form's store is **not** derived from either.

## Forms — `/api/forms`

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/` | `{ forms: [...] }`, each with `shopId` |
| POST | `/` | `{ name, templateId, language, shopId? }` |
| GET | `/:id` | `{ form, coupons }` |
| PUT | `/:id` | `{ name?, status?, config?, shopId? }` |
| POST | `/:id/duplicate` | Copies the form under a new name |
| DELETE | `/:id` | Removes the form and its coupons |
| GET/POST | `/:id/coupons` | List and create coupons |
| DELETE | `/:id/coupons/:couponId` | Delete a coupon |
| GET | `/:id/export` | `{ section, snippet, guide }` |
| GET | `/:id/export/zip` | ZIP as base64 |
| GET | `/:id/export/zip/file` | ZIP as a download |

Sending `shopId` on `PUT` rebinds the form to that store and resets its product choice. Sending `shopId: null` detaches it. Activating a form requires a store and either a Shopify variant or a manual price.

## Shopify — `/api/shopify` and `/auth/shopify`

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/shopify/start?shop=` | Redirects to the Shopify consent screen |
| GET | `/auth/shopify/callback` | Verifies state and HMAC, stores an expiring offline token |
| GET | `/api/shopify/status` | `{ shop, shops }` |
| GET | `/api/shopify/products?formId=&search=` | Products of the form's store |
| POST | `/api/shopify/sync-product` | `{ formId, variantGid }` |
| POST | `/api/shopify/disconnect` | `{ shopId? }`; required when more than one store is connected |

## Public form API — `/api/public`

No session is required. CORS is allow-listed (app origin, `PUBLIC_ALLOWED_ORIGINS`, connected `*.myshopify.com` stores).

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/forms/:publicId` | Public configuration of an active form |
| GET | `/communes?wilaya=` | Communes, with delivery overrides |
| POST | `/quote` | `{ formPublicId, wilaya, commune, method, quantity, variantGid?, couponCode? }` |
| POST | `/orders` | Submission; requires an idempotency key |

Order responses:

| Status | `code` | Meaning |
| --- | --- | --- |
| 200 | — | Order created, total matched the quote |
| 409 | `coupon_*` | Coupon rejected or exhausted; no order |
| 422 | validation | Invalid phone, wilaya or commune |
| 502 | `total_mismatch` | Order exists in Shopify with a different total; do not retry |
| 502 | `unknown` | Outcome unknown; check Shopify before retrying |
| 503 | `store_unavailable` | The store needs reconnecting |

## Webhooks

`POST /webhooks/shopify` verifies the HMAC with `SHOPIFY_API_SECRET`; `app/uninstalled` disconnects the store.

## Health

`GET /api/health` → `{ ok: true, service: "codflow-dz", version }`.
