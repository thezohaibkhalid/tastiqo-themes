# tastiqo-bold browser tests

Playwright library (preinstalled), no test runner.

1. Serve the theme from a go-back build that has the storefront-theme
   changes (`THEME_SOURCE_DIR=<dir>` with `<dir>/themes/public/tastiqo-bold`
   → this repo, `account_themes.r2_folder = 'tastiqo-bold'`), the
   busy-restaurant fixture, `EMAIL_PROVIDER=log`, and a Nominatim-compatible
   mock at `GEOCODER_BASE_URL` (any server answering `/reverse` and serving
   `/img/*.svg` for the banner test).
2. Branches open all day for order tests (the fixture closes at 03:00).
3. Rendered fixtures: `BOLD_E2E_OUT=<dir> TASTIQO_THEMES_DIR=<themes> go test -run WriteE2E ./internal/theme/` in go-back.
4. `STOREFRONT=http://<sub>.localhost:<port> API=http://localhost:<port> FIXTURES=<dir> EMAIL_LOG_DIR=<dir> node tests/e2e/storefront.e2e.js`
   and `node tests/e2e/break.e2e.js` (same variables). `ONLY=<text>` runs matching tests.
