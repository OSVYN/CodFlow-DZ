# Shopify app setup

## Scopes

CodFlow DZ requests exactly two scopes:

- `read_products` — to list products and read the selected variant's price and image.
- `write_orders` — to create the draft COD order with `orderCreate`.

Change them in `oauthScopes()` (`src/worker/shopify.ts`) **and** in the Shopify app configuration; they must match, or the install is rejected.

## URLs

| Shopify field | Value |
| --- | --- |
| App URL | `https://<origin>` |
| Allowed redirection URL(s) | `https://<origin>/auth/shopify/callback` |
| Webhook endpoint | `https://<origin>/webhooks/shopify` |

The install starts at `GET /api/shopify/start?shop=<store>.myshopify.com`. The shop domain is validated, a signed `state` is stored in a short-lived HttpOnly cookie, and the callback verifies both the state and Shopify's HMAC before exchanging the code.

## Offline tokens are expiring tokens

Shopify's expiring offline tokens are what this app uses. The exchange request carries `expiring=1` in the **POST body** (the auth URL alone is not sufficient), and the response's `expires_in` and `refresh_token_expires_in` are stored next to the encrypted tokens.

Refreshing:

- `ensureAccessToken` re-reads the shop row from D1, because another isolate may have rotated the token already.
- A lease (`shops.refresh_lock`) is claimed with a conditional `UPDATE ... RETURNING`, so exactly one isolate refreshes; the others poll D1 and reuse the new token.
- Every refresh rotates the refresh token and stores the new one before the lease is released.
- A rejected refresh (`invalid_grant`) clears the stored tokens and raises a connection error the merchant sees as *reconnect the store*. It never leaves a half-connected row behind.

## Creating the order

`createShopifyOrder` (`src/worker/orders.ts`) sends one `orderCreate` mutation:

- line item for the selected variant,
- the COD shipping line with the quoted delivery fee,
- quantity discount and coupon discount as order-level discount allocations,
- tags `CodFlow DZ`, `COD` and the form's public id as a custom attribute,
- `financial_status: PENDING`, `inventory_behaviour: BYPASS`.

Afterwards the stored order total is compared with the server-calculated total. **If they differ, the order is not reported as a success**: the idempotency key becomes `unknown`, the coupon stays consumed (the order exists), and the customer is told to contact the store.

## Form ↔ store binding

`forms.shop_id` is the only source of a form's store.

- An OAuth callback never assigns unassigned forms, and never rewrites another form's currency.
- Creating a form uses an explicit `shopId`; the "only one store connected" shortcut applies solely when the account has exactly one store.
- Changing a form's store resets its product choice, since a variant id belongs to one store.
- `GET /api/shopify/products` and `POST /api/shopify/sync-product` resolve the store from the form, never from the account's latest store.

## Webhooks

`POST /webhooks/shopify` verifies the HMAC with `SHOPIFY_API_SECRET`. `app/uninstalled` disconnects the store: tokens are cleared and `disconnected_at` is set, while the merchant's forms and orders stay for history.
