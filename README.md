# Boostify

A Shopify app with six conversion tools for the online store:

| Feature | Admin page | Storefront |
| --- | --- | --- |
| Announcement bars | `app/routes/app._index.tsx` | `assets/announcement-bar.js` |
| Sticky Add to Cart | `app/routes/app.sticky-cart.tsx` | `assets/sticky-cart.js` |
| Cart Progress Bar | `app/routes/app.cart-progress.tsx` | `assets/cart-progress.js` |
| Product Bundles (+ checkout discount) | `app/routes/app.bundles.tsx` | `assets/bundle.js`, `extensions/bundle-discount` |
| Cart Recommendations | `app/routes/app.cart-upsell.tsx` | `assets/cart-upsell.js` |
| Low Stock Alert | `app/routes/app.low-stock.tsx` | `assets/low-stock.js` |

Storefront files are in `extensions/boostify-theme/`.

## How it fits together

- **Settings:** each feature's settings are one JSON app metafield (`boostify.<key>`).
  - `app/<feature>.ts` holds the defaults and a `sanitize*()` function. The server always runs it before saving.
  - The pages load and save through `app/settings.server.ts`. The form state lives in `app/settings.ts`.
- **Storefront:** the theme app extension reads the metafields in Liquid. Each feature has an app embed (placed automatically) and a section block (placed by the merchant).
  - The scripts are plain JavaScript with no build step.
  - `scripts/sync-bar-css.mjs` copies their CSS into `app/*.generated.css` so the admin previews match the store. Edit the CSS in `extensions/boostify-theme/assets/`.
- **Bundle discount:** a Shopify Function (`extensions/bundle-discount`). It reads the bundles that the Bundles page writes to the discount's metafields.
- **Database:** stores only Shopify login sessions (Prisma). Boostify keeps no customer data. The privacy webhooks are handled in `app/routes/webhooks.compliance.ts`.

## Develop

```
npm install
npm run dev          # Shopify CLI: tunnel, app server, extensions
```

## Check

```
npm test             # unit tests (settings, discount function)
npm run typecheck
npm run lint
npm run build
```

## Deploy

1. Host the app server, for example with Docker (`Dockerfile`) on Fly.io, Render or Railway. Set these environment variables:
   - `SHOPIFY_APP_URL`
   - `SHOPIFY_API_KEY`
   - `SHOPIFY_API_SECRET`
   - `DATABASE_URL`, if you switch to Postgres
2. Point `application_url` and `[auth] redirect_urls` in a production app config at that URL. Use `shopify app config link` to create a separate `shopify.app.production.toml`.
3. Run `shopify app deploy`. This releases the app config, the theme extension and the discount function.
