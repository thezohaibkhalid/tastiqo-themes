# tastiqo-bold: changes for the theme docs (storefront-theme branch)

Draft for the docs agent to fold into `tastiqo-docs/content/themes/*`.
Everything below is on branch `storefront-theme` (go-back worktree
`wt/go-back-theme`, theme repo `tastiqo-bold`). Feature objects marked
*(uk-…)* come from other branches; the theme hides their sections when the
object is absent, so it also renders on today's main.

## New Liquid objects and fields

### `category.banner` / `collection.banner` (storefront-theme, go-back)

**Images only** (owner decision, 30 Nov): no text over the picture, no
generated banners. Nil when the category has no banner: show a plain heading.

| Field | Notes |
| --- | --- |
| `desktop_image` | Computer image, always **3:1**, stored 2400 × 800 px |
| `mobile_image` | Phone image, **4:3**, 1200 × 900 px; equals `desktop_image` when none was set (centre-crop it) |
| `has_mobile` | false when `mobile_image` is the computer image |
| `desktop_aspect`, `mobile_aspect` | `"3:1"`, `"4:3"` |
| `desktop_width/height`, `mobile_width/height` | 2400 × 800, 1200 × 900 |

Render each at exactly its ratio (`aspect-ratio` box, `object-fit: cover`),
alt text = the category name. The editor (dashboard Menu → category → Website
banner, tastiqo-admin → Restaurants → Category banners) states the shape,
refuses pictures under 1600 px (computer) / 900 px (phone) wide, accepts an
upload or a pasted link (downloaded once into the media library) and crops
to the exact ratio; the server stores the cropped JPEG and refuses images
that are not the restaurant's own or not the right shape.
`category.collage[]` (up to 3 dish photos) remains for category thumbnails.

### Feature objects (other branches)

| Object | From | Used by |
| --- | --- | --- |
| `loyalty` | uk-loyalty | header chip, `loyalty-explainer`, `main-rewards`, checkout rewards box |
| `promotions`, item `promo_badge`, `happy_hour_active`, `happy_hour_price(Money)` | uk-loyalty | `offers-strip`, card badges and prices, checkout promo field |
| `bundles` | uk-loyalty | `meal-deals` |
| `gift_cards` | uk-loyalty | `gift-cards`, drawer link |
| `bookings` | uk-bookings | `book-table`, header CTA, account "My table bookings" |
| `allergens`, item `allergenList`, `allergenStatus`, `allergenAttr`, `dietary`, `dietaryAttr`, `spiceLevel`, `spiceName` | uk-allergens | card icons, item page, menu filter, checkout allergy note |
| cookie `tq_table_mode` | uk-payments | table bar |

Field lists: each branch's contract (see `docs/backend-contract-needs.md`).

### Platform extension points (go-back, storefront-theme)

* `theme.RegisterContextExtension(name, fn)`: add a top-level Liquid object
  without editing `RenderContext` (restaurant-level data only; 300 ms budget;
  nil = feature off).
* `MenuItemContext.Extra` / `ProductContext.Extra`: add fields to items.

## New route

| URL | Template | `request.page_type` |
| --- | --- | --- |
| `/account/rewards` | `account-rewards` | `customers/account` |

`/rewards`, `/gift-cards` (uk-loyalty), `/book`, `/book/manage`
(uk-bookings) and `/t/<token>`, `/table` (uk-payments) are platform pages that
themes link to and cannot override.

## New sections

| Section | What | Hidden when |
| --- | --- | --- |
| `loyalty-explainer` | Program name, headline, 3 steps (order, earn, treat yourself), tiers, welcome bonus, Join / "You have £12.50" | `loyalty.enabled` false |
| `main-rewards` | My rewards page: balance (credit / points / stamp card), pending, tier + progress, expiring soon, rewards ready to use ("Use on my order"), history timeline grouped by month with order links, join with unticked marketing consent, sign in | (always renders; says "not available" when rewards are off) |
| `offers-strip` | Automatic offers and happy hours with live badges | `promotions.enabled` false or nothing to show |
| `meal-deals` | Meal deal cards + step-by-step choice pop-up; adds one bundle line to the cart | no `bundles` |
| `gift-cards` | Design + amount, hands off to `gift_cards.url`; balance check | `gift_cards.enabled` false |
| `book-table` | Guests → date → time inline (live availability), hands off to `/book` prefilled; plain GET form without JS | `bookings.enabled` and `bookings.any_branch` false |

All have a `layout` select and presets (category "Rewards & offers" or
"Bookings"); in the editor preview a hidden section leaves a short note.

## Changed sections and snippets

* `menu-grid`: the category's banner picture above its heading (setting
  `category_banners`: auto / on / off); "Allergies & diet" filter above the menu.
* `main-collection`: banner picture above the h1 (`show_banner`).
* `header`: rewards balance chip, "Book a table" (`show_booking`,
  `booking_label`); drawer links to rewards, booking, gift cards.
* `main-cart`: Locate me in the address form, allergy declaration, promo
  code, rewards redemption, adjustment rows and "You'll earn …" from the quote.
* `main-account`: rewards card, My table bookings, add an address with Locate me.
* `main-item`: allergens and diet panel, happy-hour badge.
* `card-item`: allergen icons, promo / happy-hour badge and price, data
  attributes for the filter; drawn artwork when a dish has no photo.
* `card-category`, `category-tabs`: dish photo or drawn artwork when a
  category has no photo.
* New snippets: `category-banner`, `dish-art`, `allergen-icons`,
  `allergen-glyph`, `allergen-filter`, `table-bar`.

## New theme settings (`settings_schema.json`)

| Group | Key | Default |
| --- | --- | --- |
| Category banners | `category_banners` (checkbox: show banners on the menu) | true |
| Ordering | `show_allergen_icons`, `show_allergen_filter` | true |
| | `map_tile_url`, `map_tile_attribution` | OpenStreetMap |

## JavaScript

* `assets/features.js` (deferred, after `theme.js`): feature modules; every
  module stays hidden on 404 from its endpoint.
* `assets/map-picker.js` (loaded on first use, ~10 KB, no libraries): the
  Locate me map.
* `theme.js` exposes `window.TB` (`api`, `Auth`, `Cart`, `money`, `toast`,
  `openDialog`, `onCheckout`, `addOrderExtra`, `locate`, …) and fires
  `tb:ready`. Cart lines may carry `bundle`.

### Storefront endpoints used

`/api/storefront/geo/{config,reverse,check}` (go-back, this branch);
`/api/storefront/rewards/*`, `/api/storefront/checkout/quote`,
`/api/storefront/gift-cards/balance` (uk-loyalty);
`/api/storefront/bookings/availability`, `/api/storefront/bookings/mine`
(uk-bookings; `mine` requested); `/api/storefront/table/{bill,leave}` (uk-payments).

## Locate me

"Use my current location" in the delivery-area chooser, the checkout address
form and the account address book: asks the browser once (clear messages for
blocked, timed out, inaccurate or unavailable location and for http pages),
shows a map with a draggable pin (tap the map, arrow keys, +/− zoom),
reverse-geocodes through the server (no key in the browser), shows whether
and from which branch the restaurant delivers there, and saves the exact pin
with the address. The server refuses an order whose pin is outside the chosen
area's radius.

## Fixes

* Choosing a branch or a delivery area never switched the branch: the theme
  posted multipart form data, which the server's set-branch handler ignored
  (400). The theme now posts url-encoded data and the server accepts both.
* First-visit location chooser opens after the page has loaded and gone idle
  (it forced a full layout during first paint).
* Menu categories and lower homepage sections use `content-visibility: auto`.
* Default favicon (no more 404 page render for `/favicon.ico`); a default
  meta description when the restaurant has none.
* Long names (Urdu, emoji, words without spaces) wrap.

## Packaging note

`docs/` and `tests/` are development folders of the theme repository. The
upload validator refuses unknown top-level folders, so the ZIP must contain
only `layout/ templates/ sections/ snippets/ config/ assets/`.

## Hero slides (not changed yet; see HANDOFF.md)

Owner decision: the Website Editor's hero-carousel `slide` blocks stay the
single source for hosted sites, and `GET /api/v1/public/storefront-content`
should return them (custom-site accounts keep Site Content slides). The
contract (block settings `image`, `mobile_image`, `link_type` + `link_target`,
`starts_on`, `ends_on`, `show_in_app`, `show_on_website`) and the extraction
are designed in HANDOFF.md but not built; the slider works as before.
