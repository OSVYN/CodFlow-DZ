# Installing an exported form in Shopify

CodFlow DZ exports plain theme code. Nothing is installed through the Shopify API, and the exported code contains no credentials — only the public form id and the CodFlow worker origin.

## 1. Export

In the builder, open **Export**:

- **Section** — `sections/codflow-form.liquid`, for any Online Store 2.0 theme. Add it in the theme editor.
- **Snippet** — an inline block for themes that prefer `{% render %}` or a page template.
- **ZIP** — the section, the snippet, the assets manifest and this installation text, ready to upload with *Online Store → Themes → Add theme*.

The ZIP is also available from the API as `GET /api/forms/:id/export/zip`.

## 2. Install

### Option A — theme editor (Online Store 2.0)

1. Shopify admin → **Online Store → Themes → ... → Edit code**.
2. Create `sections/codflow-form.liquid` and paste the exported section.
3. **Customize** the theme, open the product page template.
4. **Add section → CodFlow COD Form**, then save.

### Option B — upload the ZIP

1. **Online Store → Themes → Add theme → Upload zip file**.
2. Publish it, or copy the section file into your live theme with *Edit code*.

### Option C — page template

1. Create a page in Shopify, note its handle.
2. Add a `page.codflow.json` template with the exported section.
3. Point the form's success URL at that page if you want a dedicated thank-you screen.

## 3. Configure the block

The section exposes settings for the heading, the display mode and the product. The product may come from:

- the product selected in the builder (a Liquid variant id), or
- the page's own product, when the block sits on a product template.

## 4. Test before publishing

1. Open the storefront page that shows the block.
2. Fill the form with a real Algerian phone number and wilaya.
3. Check the delivery fee changes with the wilaya and the delivery method.
4. Submit, then open **Orders** in Shopify and confirm:
   - a new order with the `CodFlow DZ` and `COD` tags,
   - the item, quantity and total that the form quoted,
   - payment method *Cash on Delivery (COD)* in the order's custom attributes.

If the order does not appear, read [TROUBLESHOOTING.md](TROUBLESHOOTING.md).

## 5. Updating an installed form

Editing the form in CodFlow DZ does **not** change the installed theme code: the exported block loads the live form configuration from the worker, so settings, fees and coupons update immediately. Re-export only when you change the **display mode** or move the block to another template.

## Uninstalling

Remove the section from the theme editor (or delete `sections/codflow-form.liquid`), then delete the form in CodFlow DZ. Orders already created stay in Shopify.
