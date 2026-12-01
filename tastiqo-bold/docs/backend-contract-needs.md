# tastiqo-bold: backend contract needs

What the theme (branch `storefront-theme`) builds against, where the uk-*
contracts were missing or ambiguous, and what the theme assumes until the
lead reconciles. Every feature section hides itself when its Liquid object
is absent or `enabled` is false, and every browser call treats 404 as
"feature not available", so the theme renders on today's backend.

Contracts read (30 Nov 2026):
`wt/go-back-loyalty/docs/openapi/loyalty-promotions-liquid.md` + `loyalty-promotions.yaml`,
`wt/go-back-bookings/docs/openapi/bookings-liquid.md` + `bookings.yaml`,
`wt/go-back-allergens/docs/developer/allergens.md`,
`wt/go-back-payments/docs/developer/in-person-payments.md` §1.
(`docs/developer/loyalty-and-promotions-api.md` and `bookings-api.md` did not exist yet.)

## 0. How feature objects reach Liquid (storefront-theme, go-back)

Branch `storefront-theme` adds two merge-friendly extension points so feature
branches do not all edit `internal/theme/types.go` and the mappers:

* `theme.RegisterContextExtension(name, fn)` (`internal/theme/extensions.go`):
  a top-level Liquid object (`loyalty`, `promotions`, `bundles`,
  `gift_cards`, `bookings`, `allergens`). Called by the context builder on a
  bindings-cache miss, 300 ms budget, panics and nil results skipped.
  Values must be the same for every visitor of the branch.
* `MenuItemContext.Extra` / `ProductContext.Extra` (`map[string]interface{}`):
  per-item feature fields (`allergenList`, `allergenAttr`, `promo_badge`,
  `happy_hour_price`, …) merged into the item JSON.

**Ask:** uk-loyalty, uk-bookings and uk-allergens register their objects
through these instead of new `RenderContext` fields (or keep their fields;
the theme reads the same Liquid names either way).

## 1. Loyalty, promotions, meal deals, gift cards (uk-loyalty)

| # | Need | Theme assumes now |
| --- | --- | --- |
| L1 | **Two "My rewards" pages.** uk-loyalty serves a platform page at `/rewards`; the theme adds a themed page at `/account/rewards` (route registered on storefront-theme, template `account-rewards`). | Theme links (header chip, account card, explainer CTA) go to `/account/rewards`. Lead: keep both (platform page for custom/headless sites) or point `routes.rewards` at `/account/rewards` when the active theme ships `templates/account-rewards.json`. |
| L2 | `GET /api/storefront/rewards/me/history` page shape is "v1 history page" without field names. | Reads the list from the array itself, `entries` or `data`; next cursor from `next_before` or `next_cursor`, else the last entry's `created_at` when a full page (20) came back; passes `?limit=20&before=<cursor>`. Please document `{entries: LoyaltyEntry[], next_before: string|null}`. |
| L3 | `GET /api/storefront/rewards/me/rewards` shape. | Array, or `{rewards: [...]}` / `{data: [...]}`; each `Reward.apply` (PricingIntent) is stored and sent with the next quote/order. |
| L4 | `POST /api/storefront/orders` must accept the same `pricing` (PricingIntent) and bundle lines as `/api/storefront/checkout/quote` (the contract only says the quote changed and that `/checkout` reads bundle lines). | The theme's own checkout (`/cart`) sends `pricing` and `{bundle:{bundle_id,choices}, quantity}` lines to `POST /api/storefront/orders`. |
| L5 | Quote request body for the theme checkout. | `{branch_id, order_type, delivery_area_id?, items[], pricing}`; amounts in the response are major units (yaml); 404/405 from the quote = feature off, the theme keeps its local estimate. |
| L6 | `loyalty_earn_estimate` unit. | Same unit as `loyalty.unit`: credit = major units, points/stamps = integers. |
| L7 | Bundles in Liquid: `price` / `options[].upcharge` units. | Minor units (Liquid convention), formatted strings `priceMoney`, `upchargeMoney`; the theme reads `{{ deal | json }}` (not `deal.json`) into a data attribute. |
| L8 | Gift card purchase hand-off. | Theme form GETs `gift_cards.url` (default `/gift-cards`) with `amount=<major units>&design=<id>`. Please prefill from these query parameters. |
| L9 | `/gift-cards` route. | Platform page (uk-loyalty) owns `/gift-cards`; the theme ships no gift card template, only the `gift-cards` section (buy hand-off + balance check via `POST /api/storefront/gift-cards/balance`). |
| L10 | Header chip data. | `GET /api/storefront/rewards/me` → `member`, `balance.display`; hidden when `member` is null. |
| L11 | `promotions.offers[].schedule`, `happy_hours[].active_now`, item `promo_badge`, `happy_hour_active`, `happy_hour_price(Money)`. | Used as documented. A live happy hour replaces the card price with `happy_hour_priceMoney` (display only). |

## 2. Table bookings (uk-bookings)

| # | Need | Theme assumes now |
| --- | --- | --- |
| B1 | The flow is platform-owned (`/book`); the task asks for a fast in-theme flow. | Section `book-table`: guests → date → time inline (live `GET {bookings.api}/availability?branch_id&date&party_size`), then **hands off** to `{bookings.base_url}?branch&party&date&time` for details + confirm. No-JS fallback: plain GET form. No `templates/book.json`. |
| B2 | **`GET /api/storefront/bookings/mine`** (customer token) for "My table bookings" on the account page. Only v1 has `/bookings/mine`. | Card stays hidden until it answers 200 with an array (or `{bookings: []}`); uses `starts_at`, `party_size`, `reference`, `status`, `manage_url`. |
| B3 | Availability field names. | `bookable`, `reason`, `slots[{time, available}]` per `DayAvailability`. |
| B4 | `utils.today` for the date chips. | Restaurant-local today (already on main); chips cover 7 days, the date input any day up to `max_days_ahead` (server validates). |

## 3. Allergens (uk-allergens)

| # | Need | Theme assumes now |
| --- | --- | --- |
| A1 | Item fields `allergenList[{key,name,color,may_contain}]`, `allergenStatus`, `allergenAttr`, `dietary[{key,name}]`, `dietaryAttr`, `spiceLevel`, `spiceName`; global `allergens.all`, `allergens.dietary`, `allergens.notice`. | Used as documented; colours pass the theme's hex check; icons are the theme's own SVG per stable key (emoji `icon` not used). |
| A2 | Option-level allergens in the options pop-up. | Not shown yet (the pop-up keeps its JSON); follow-up. |
| A3 | Order `allergy` on `POST /api/storefront/orders`. | `{allergens: [keys], note}` sent only when something was ticked or typed; the menu filter's exclusions pre-tick it. |

## 4. QR table mode (uk-payments)

| # | Need | Theme assumes now |
| --- | --- | --- |
| P1 | Cookie `tq_table_mode` (non-HttpOnly JSON `{table,label,branch}`) on the restaurant host, `Path=/`. | Theme bar "Table 7 · Dine-in · Soho", links to `/table` and `/table#bill`, hides delivery/pickup. |
| P2 | `GET /api/storefront/table/bill` → `remaining_minor`, `closed`. | Shows "£28.13 to pay" when > 0. |
| P3 | `/table#bill` | Please open the bill view for this fragment. |
| P4 | `POST /api/storefront/table/leave` | "Leave" button; the theme also clears its copy of the cookie. |

## 5. Locate me (storefront-theme, implemented)

`GET /api/storefront/geo/reverse`, `POST /api/storefront/geo/check`,
`GET /api/storefront/geo/config` (go-back `docs/openapi/geocoding.yaml`),
same on `/api/v1/public/geo/*` for apps. Addresses keep the exact pin
(`lat`/`lng`, 7 decimals); orders are refused when the saved pin is farther
than `accounts.location_match_km` from the chosen area's centre.
Map tiles: theme settings `map_tile_url` / `map_tile_attribution` (default
OpenStreetMap, loaded only when the map opens).
