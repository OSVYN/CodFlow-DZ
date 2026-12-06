# Troubleshooting

## The form does not appear on the storefront

- Confirm the section was added to the template you are actually viewing (theme editor → the page's template).
- A form set to **inactive** returns 404 from `/api/public/forms/:publicId`, and the block renders nothing.
- Check the browser console: a CORS error means the storefront origin is not allowed. Add it to `PUBLIC_ALLOWED_ORIGINS`, or use the store's `*.myshopify.com` domain, which is allowed automatically while the store is connected.

## "This store is temporarily unavailable" (503, `store_unavailable`)

The worker could not obtain a valid access token. Either the token is being refreshed by another request (retry in a few seconds) or the refresh token was rejected by Shopify.

- Merchant action: **Connect → Reconnect** for that store.
- A rejected refresh clears the stored tokens on purpose; the form keeps working for nothing until the store is reconnected.

## The order was created with a different total (502, `total_mismatch`)

The order exists in Shopify, so retrying would duplicate it. The customer is told to contact the store.

Common causes:

- a Shopify automatic discount or a currency rounding at checkout that CodFlow cannot represent exactly,
- a coupon applied twice from two tabs (the second submission is blocked by idempotency, so this is unlikely),
- a variant price changed between the quote and the submission.

Check the order in Shopify and refund or edit it there. CodFlow records the mismatch against the idempotency key with the order name.

## "We could not confirm the order with Shopify" (502, `unknown`)

The request failed in a way where the order may or may not exist — a network error, a timeout, or a GraphQL failure after the mutation. Do **not** retry blindly:

1. Search the order in Shopify (it carries the form's public id as a custom attribute).
2. If it exists, mark it handled; if not, the customer may submit again with a fresh idempotency key.

## Products do not load in the builder

- `GET /api/shopify/products` needs `formId`; a form without a store returns *This form has no store connected*. Pick a store in the builder's Product tab.
- A 502 means Shopify refused the call: reconnect the store, or check that the app still has `read_products`.

## "Choose a Shopify product before activating this form"

A form with `product.mode = "shopify"` cannot be activated without a variant. Select the product, then activate. Manual-price forms need a price instead.

## Local development

- `npm run dev` writes random secrets into `.dev.vars` when they are missing. Deleting that file and rerunning regenerates them; existing sessions and stored tokens stop working.
- After adding a migration, run `npm run db:migrate` — the local D1 keeps its old schema otherwise.
- `SHOPIFY_API_SECRET` is required for OAuth and webhooks. Without it, connecting a real store fails at the callback with `oauth_failed`.

## Where the logs are

- Local: the `npm run dev` console.
- Production: `wrangler tail` (observability is enabled in `wrangler.jsonc`).

Order failures log a line starting with `CodFlow order total mismatch` or `Order creation failed`, with the idempotency key in the request context.
