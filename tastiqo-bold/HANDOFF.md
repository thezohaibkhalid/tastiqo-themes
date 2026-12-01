# HANDOFF: tastiqo-bold (branch master of this repo; storefront-theme work)

## Done (committed)
- **Category banners, image only** (`snippets/category-banner.liquid`, CSS §13): 3:1 on computers, 4:3 on phones (phone image or centre crop), exact-ratio box (no layout shift), alt = category name, plain heading when none. Generated fallback removed.
- Feature sections against the uk-* contracts, all hidden when their object/endpoint is absent: rewards (`loyalty-explainer`, `main-rewards` at /account/rewards, header chip, checkout redemption), promotions (`offers-strip`, promo code + quote), meal deals (`meal-deals`), gift cards (`gift-cards`), bookings (`book-table`, account card), allergens (icons, filter, checkout declaration), QR table bar (`table-bar`).
- Locate me (`assets/map-picker.js`, lazy): browser location, draggable pin, reverse geocoding + delivery check via /api/storefront/geo/*.
- Fixes: branch switching posted multipart (server ignored it); booking API base shadowed; deferred first-visit chooser; content-visibility; favicon; meta description; long-name wrapping.
- Docs: `docs/CHANGES.md` (for the docs agent), `docs/backend-contract-needs.md`, screenshots in `docs/screenshots/`.
- Lighthouse mobile (local): home 99/100/100/100, menu 100/100/100/100 (perf/a11y/best practices/SEO).

## Not started / partial
- **Hero slides as the app's source (owner decision)**: not built; slider unchanged. Design:
  1. go-back `internal/themeslides`: read the account's published theme `templates/index.json` (theme loader), walk `header_order`/`order`/`footer_order`, take non-disabled blocks of type `slide`, settings with schema defaults; contract ids `image`, `mobile_image`, `link_type` (category|product|deals|rewards|booking|url) + `link_target` (id or URL), `starts_on`/`ends_on` (YYYY-MM-DD, restaurant-local), `show_in_app` (default true), `show_on_website` (default true); legacy ids mapped (`link_collection`, `link_product`, `link_url`, `heading`, `subheading`).
  2. In `api/v1_public` GetStorefrontContent: if `accounts.use_custom_site` is false, replace `hero.slides` with the extracted slides (fields `image_url`, `mobile_image_url`, `target {type,id|url}`, `starts_at`, `ends_at`, `desktop_aspect_ratio` "12:5", `mobile_aspect_ratio` "1:1", legacy `title`/`subtitle`/`cta_*`); cached by the existing cachedJSON (purged on theme publish).
  3. tastiqo-bold `sections/hero-carousel.liquid`: add the contract ids (keep old ids working), image-only by default with the ratio in the setting info; crop shapes exist already (`bannerimage.SlideDesktop/SlideMobile`).
  4. Tests: extraction order, schedule boundaries, show_in_app, legacy ids, theme without the contract, hosted vs custom switch, Rapid parser (`rapid-app/src/lib/storefront-content.ts`).
- Option-level allergens in the options pop-up.

## Run and test
- Go render tests: `TASTIQO_THEMES_DIR=<dir containing tastiqo-bold> go test ./internal/theme/` in wt/go-back-theme.
- Browser tests: `tests/e2e/README.md` (`storefront.e2e.js`, `break.e2e.js`).

## Merge notes
- Packaging: upload only `layout/ templates/ sections/ snippets/ config/ assets/` (not `docs/`, `tests/`, `HANDOFF.md`).
- `/rewards`, `/gift-cards`, `/book`, `/table` are platform pages of other branches; the theme links to them.
