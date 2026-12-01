/* eslint-disable no-console */
// Browser tests for tastiqo-bold (Playwright library, no test runner).
//
//   Live storefront (go-back serving this theme, see tests/e2e/README.md):
//     banners (homepage + menu, with and without a category banner),
//     Locate me → pin → address filled → order placed with lat/lng.
//   Rendered fixtures (pages rendered by go-back's Liquid engine with
//   contract-shaped feature objects, APIs mocked per the uk-* contracts):
//     allergen filter, booking flow, My rewards, promo code + rewards at
//     checkout, QR table bar.
//
// Run: STOREFRONT=http://zohaib-khalid.localhost:9200 API=http://localhost:9200 \
//      FIXTURES=/path/to/e2e-fixtures EMAIL_LOG_DIR=/path/to/emails \
//      node tests/e2e/storefront.e2e.js
const { chromium } = require('playwright');
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const THEME = path.resolve(__dirname, '..', '..');
const SF = process.env.STOREFRONT || 'http://zohaib-khalid.localhost:9200';
const API = process.env.API || 'http://localhost:9200';
const FIX = process.env.FIXTURES || '';
const EMAILS = process.env.EMAIL_LOG_DIR || '';
const OWNER = { email: process.env.OWNER_EMAIL || 'zohaibkhalid.pk@gmail.com', password: process.env.OWNER_PASSWORD || 'TastiqoOwner2026!' };
const SHOTS = process.env.SHOTS || path.join(THEME, 'docs', 'screenshots');
const PIN = { latitude: 24.8152, longitude: 67.0311, accuracy: 25 }; // Clifton, Karachi (fixture delivery area)
const BLANK_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');

const results = [];
async function test(name, fn) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  const t0 = Date.now();
  try { await fn(); results.push({ name, ok: true, ms: Date.now() - t0 }); console.log('  ✓ ' + name); }
  catch (e) { results.push({ name, ok: false, err: e }); console.log('  ✗ ' + name + '\n    ' + (e && e.stack || e).toString().split('\n').slice(0, 4).join('\n    ')); }
}
// Storefront calls go to the API with the restaurant's Host header (Node
// does not resolve *.localhost the way browsers do).
const http = require('http');
function sf(p, opts = {}) {
  const u = new URL(SF + p), api = new URL(API);
  return new Promise((resolve, reject) => {
    const req = http.request({ host: api.hostname, port: api.port, path: u.pathname + u.search, method: opts.method || 'GET',
      headers: Object.assign({ Host: u.host }, opts.headers || {}) }, (res) => {
      let t = ''; res.on('data', (c) => { t += c; }); res.on('end', () => { let b = null; try { b = t ? JSON.parse(t) : null; } catch (e) { b = t; } resolve({ status: res.statusCode, body: b }); });
    });
    req.on('error', reject); if (opts.body) req.write(opts.body); req.end();
  });
}
async function json(url, opts) {
  const r = await fetch(url, opts);
  const t = await r.text();
  let b = null; try { b = t ? JSON.parse(t) : null; } catch (e) { b = t; }
  return { status: r.status, body: b };
}
async function otpFor(email) {
  const slug = email.replace('@', '_at_');
  let files = [];
  for (let i = 0; i < 50 && !files.length; i++) {
    files = fs.readdirSync(EMAILS).filter((f) => f.includes('customer_otp_' + slug) && f.endsWith('.html')).sort();
    if (!files.length) await new Promise((r) => setTimeout(r, 200));
  }
  const html = fs.readFileSync(path.join(EMAILS, files[files.length - 1]), 'utf8');
  return /<title>(\d{6}) /.exec(html)[1];
}
async function blockTiles(ctx) {
  await ctx.route(/tile\.openstreetmap\.org|fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, contentType: 'image/png', body: BLANK_PNG }));
}
async function newPage(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 390, height: 844 }, deviceScaleFactor: opts.dpr || 1, colorScheme: opts.scheme || 'light', ...(opts.geo ? { geolocation: opts.geo, permissions: ['geolocation'] } : {}) });
  await blockTiles(ctx);
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  return { ctx, page };
}

// Serves a rendered fixture page and the theme's own assets.
async function fixture(page, name, mocks = {}) {
  // Pickup + branch chosen: the first-visit location chooser stays closed.
  await page.addInitScript(() => { try { localStorage.setItem('tb_branch_chosen', 'true'); if (!localStorage.getItem('tq_storefront_order_type')) localStorage.setItem('tq_storefront_order_type', 'pickup'); } catch (e) {} });
  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url());
    const asset = u.pathname.startsWith('/assets/') ? [null, path.basename(u.pathname)] : null;
    if (asset) {
      const f = path.join(THEME, 'assets', asset[1]);
      const type = f.endsWith('.js') ? 'application/javascript' : f.endsWith('.css') ? 'text/css' : 'application/octet-stream';
      return route.fulfill({ status: 200, contentType: type, body: fs.readFileSync(f) });
    }
    if (process.env.DEBUG_ROUTES) console.log("ROUTE", route.request().method(), u.pathname, Object.keys(mocks));
    for (const key of Object.keys(mocks)) {
      const [method, p] = key.split(' ');
      if (route.request().method() === method && u.pathname === p) {
        const m = typeof mocks[key] === 'function' ? mocks[key](route.request(), u) : mocks[key];
        return route.fulfill({ status: m.status || 200, contentType: 'application/json', body: JSON.stringify(m.body) });
      }
    }
    if (u.hostname === 'fixture.test') {
      const page = u.pathname === '/' ? 'index' : u.pathname.replace(/^\//, '').replace(/\//g, '_');
      const f = path.join(FIX, page + '.html');
      if (fs.existsSync(f)) return route.fulfill({ status: 200, contentType: 'text/html', body: fs.readFileSync(f) });
      return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"not found"}' });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  await page.goto('http://fixture.test' + name, { waitUntil: 'networkidle' });
}

async function signInCustomer(page, email) {
  await sf('/api/storefront/customer/auth/initiate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, full_name: 'E2E Customer' }) });
  const otp = await otpFor(email);
  const r = await sf('/api/storefront/customer/auth/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, otp }) });
  assert.strictEqual(r.status, 200, 'customer verify: ' + JSON.stringify(r.body));
  await page.addInitScript((t) => { localStorage.setItem('tastiqo_customer_tokens', JSON.stringify(t)); }, { access_token: r.body.access_token, refresh_token: r.body.refresh_token, customer: r.body.customer });
  return r.body;
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch();
  console.log('tastiqo-bold e2e');

  // ── Live: category banners ──────────────────────────────────────────
  let owner = null, karahi = null;
  if (!process.env.SKIP_LIVE) {
    const login = await json(API + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(OWNER) });
    owner = login.body && login.body.access_token;
    const cats = await json(API + '/api/menu/categories', { headers: { Authorization: 'Bearer ' + owner } });
    const list = Array.isArray(cats.body) ? cats.body : (cats.body.data || cats.body.categories || []);
    karahi = list.find((c) => c.slug === 'busy-karahi') || list[1];
  }
  const H = () => ({ Authorization: 'Bearer ' + owner, 'Content-Type': 'application/json' });

  await test('menu without a banner shows the generated fallback (no stretched photo)', async () => {
    assert(owner && karahi, 'owner login / category');
    await fetch(API + '/api/category-banners/' + karahi.id, { method: 'DELETE', headers: H() });
    const { ctx, page } = await newPage(browser, { viewport: { width: 1280, height: 900 } });
    await page.addInitScript(() => { localStorage.setItem('tb_branch_chosen', 'true'); });
    await page.goto(SF + '/menu', { waitUntil: 'networkidle' });
    const cb = page.locator('#menu-' + karahi.slug + ' .tb-cb');
    await cb.waitFor();
    assert.match(await cb.getAttribute('class'), /tb-cb--gen/);
    assert.strictEqual(await page.locator('#menu-' + karahi.slug + ' .tb-cb__title').innerText(), karahi.name);
    // No layout shift: every image is sized.
    const unsized = await page.$$eval('main img', (imgs) => imgs.filter((i) => !i.getAttribute('width') || !i.getAttribute('height')).length);
    assert.strictEqual(unsized, 0);
    assert.deepStrictEqual(page.errors, []);
    await ctx.close();
  });

  await test('owner sets a banner (staff API) → homepage and menu show it', async () => {
    const put = await json(API + '/api/category-banners/' + karahi.id, { method: 'PUT', headers: H(), body: JSON.stringify({ desktop_image_url: 'http://localhost:9291/img/karahi-wide.svg', mobile_image_url: 'http://localhost:9291/img/karahi-phone.svg', headline: 'Karahi, the Karachi way', subtitle: 'Cooked to order in iron woks', overlay_style: 'gradient', overlay_opacity: 50, focal_x: 70, focal_y: 45 }) });
    assert.strictEqual(put.status, 200, JSON.stringify(put.body));
    const bad = await json(API + '/api/category-banners/' + karahi.id, { method: 'PUT', headers: H(), body: JSON.stringify({ desktop_image_url: 'javascript:alert(1)' }) });
    assert.strictEqual(bad.status, 400);
    const pub = await json(API + '/api/category-banners/' + karahi.id, { headers: H() });
    assert.strictEqual(pub.body.banner.focal_x, 70);
    await new Promise((r) => setTimeout(r, 1200)); // page cache TTL in the local env
    for (const p of ['/', '/menu']) {
      const { ctx, page } = await newPage(browser, { viewport: { width: 1280, height: 900 } });
      await page.addInitScript(() => { localStorage.setItem('tb_branch_chosen', 'true'); });
      await page.goto(SF + p, { waitUntil: 'networkidle' });
      const cb = page.locator('#menu-' + karahi.slug + ' .tb-cb');
      await cb.scrollIntoViewIfNeeded();
      await page.waitForTimeout(300); // content-visibility: auto renders it on the next frame
      assert.match(await cb.getAttribute('class'), /tb-cb--image/);
      assert.strictEqual((await cb.locator('.tb-cb__title').textContent()).trim(), 'Karahi, the Karachi way');
      assert.match(await cb.getAttribute('style'), /--cb-pos: 70% 45%/);
      const src = await cb.locator('img').evaluate((i) => i.currentSrc);
      assert.match(src, /karahi-wide\.svg/);
      await page.waitForTimeout(300);
      await cb.screenshot({ path: path.join(SHOTS, 'banner-desktop-' + (p === '/' ? 'home' : 'menu') + '.png') });
      assert.deepStrictEqual(page.errors, []);
      await ctx.close();
    }
    // Phone: the phone image is used (art direction).
    const { ctx, page } = await newPage(browser);
    await page.addInitScript(() => { localStorage.setItem('tb_branch_chosen', 'true'); });
    await page.goto(SF + '/menu', { waitUntil: 'networkidle' });
    const img = page.locator('#menu-' + karahi.slug + ' .tb-cb img');
    await img.scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
    assert.match(await img.evaluate((i) => i.currentSrc), /karahi-phone\.svg/);
    await ctx.close();
    // Public API carries it.
    const keyless = await sf('/api/storefront/context');
    if (keyless.status === 200 && keyless.body && keyless.body.menu_categories) {
      const c = keyless.body.menu_categories.find((x) => x.id === karahi.id);
      assert(c && c.banner && c.banner.headline === 'Karahi, the Karachi way', 'context JSON banner');
    }
  });

  // ── Live: Locate me → order with lat/lng ────────────────────────────
  await test('Locate me: mocked GPS → pin → address filled → order placed with lat/lng', async () => {
    const email = 'e2e.locate.' + Date.now() + '@example.test';
    const { ctx, page } = await newPage(browser, { geo: PIN, viewport: { width: 390, height: 844 }, dpr: 2 });
    const customer = await signInCustomer(page, email);
    await page.addInitScript(() => { localStorage.setItem('tb_branch_chosen', 'true'); localStorage.setItem('tq_storefront_order_type', 'delivery'); });
    await page.goto(SF + '/menu', { waitUntil: 'networkidle' });
    // Delivery without an area: the area chooser opens; "Use my current location" picks the area from a pin.
    const chooser = page.locator('[data-tb-location-modal]');
    await chooser.waitFor({ state: 'visible' });
    await chooser.screenshot({ path: path.join(SHOTS, 'area-chooser-phone.png') });
    await chooser.locator('[data-tb-loc-locate]').click();
    await page.locator('[data-mp-check].is-ok').waitFor({ timeout: 15000 });
    const nav = page.waitForEvent('framenavigated', { timeout: 8000 }).catch(() => null); // branch switch reloads
    await page.locator('[data-mp-confirm]:not([disabled])').click();
    await nav;
    await page.waitForLoadState('networkidle');
    const areaSet = await page.evaluate(() => JSON.parse(localStorage.getItem('tb_area_info') || 'null'));
    assert(areaSet && areaSet.name, 'area chosen from the pin: ' + JSON.stringify(areaSet));
    // Add a dish without options.
    const plain = page.locator('[data-tq-add]').filter({ hasNot: page.locator('xpath=following-sibling::script') });
    const btns = await page.$$('[data-tq-add]');
    let added = false;
    for (const b of btns) {
      const hasMods = await b.evaluate((el) => !!(el.parentNode && el.parentNode.querySelector('script[data-tq-mods]')));
      if (!hasMods && await b.isVisible()) { await b.click(); added = true; break; }
    }
    if (!added) { await btns[0].click(); await page.locator('[data-tb-item-modal] [data-tb-item-submit]').click(); }
    void plain;
    await page.goto(SF + '/cart', { waitUntil: 'networkidle' });
    // The form opens by itself when the customer has no saved address yet.
    await page.waitForFunction(() => document.querySelector('[data-tb-co-addresses]').textContent.trim().length > 0);
    if (!(await page.locator('[data-tb-co-newaddr]').evaluate((d) => d.open))) await page.locator('[data-tb-co-newaddr] summary').click();
    await page.locator('[data-tb-co-geo]').click({ timeout: 8000 }).catch(async (e) => {
      await page.screenshot({ path: path.join(SHOTS, 'debug-cart.png'), fullPage: true });
      throw new Error(e.message.split('\n')[0] + ' dialogs=' + await page.evaluate(() => [...document.querySelectorAll('dialog[open]')].map((d) => d.className).join(',')) + ' url=' + page.url());
    });
    const dlg = page.locator('dialog.tb-mappick');
    await dlg.waitFor({ state: 'visible' });
    await page.locator('[data-mp-status]').filter({ hasText: 'Found you' }).waitFor({ timeout: 15000 });
    await page.locator('[data-mp-check].is-ok').waitFor({ timeout: 10000 });
    await page.waitForTimeout(200);
    await dlg.screenshot({ path: path.join(SHOTS, 'locate-me-phone.png') });
    // Drag the pin ~40 px right/down and wait for the new lookup.
    const pin = page.locator('[data-mp-pin]');
    const box = await pin.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 30, { steps: 8 });
    await page.mouse.up();
    await page.locator('[data-mp-addr]').filter({ hasText: 'Khayaban-e-Saadi' }).waitFor();
    await page.locator('[data-mp-check].is-ok').waitFor();
    // Keyboard nudges work too.
    await pin.focus(); await page.keyboard.press('ArrowLeft');
    await page.locator('[data-mp-check].is-ok').waitFor();
    await page.locator('[data-mp-confirm]:not([disabled])').click();
    await dlg.waitFor({ state: 'hidden' });
    const line1 = await page.locator('[data-tb-co-addr-form] [name=address_line1]').inputValue();
    assert.match(line1, /Khayaban-e-Saadi/, 'address filled from reverse geocoding');
    const nav2 = page.waitForEvent('framenavigated', { timeout: 6000 }).catch(() => null);
    await page.locator('[data-tb-co-addr-form] button[type=submit]').click();
    // Saving applies the pin's delivery area and branch (may reload once).
    await nav2;
    await page.waitForLoadState('networkidle');
    await page.waitForFunction(() => document.querySelector('[data-tb-co-addresses] input[name=tb-addr]'), null, { timeout: 15000 });
    const addrs = await sf('/api/storefront/customer/addresses', { headers: { Authorization: 'Bearer ' + customer.access_token } });
    const saved = (Array.isArray(addrs.body) ? addrs.body : addrs.body.addresses)[0];
    assert(saved.lat && saved.lng, 'address saved with lat/lng: ' + JSON.stringify(saved));
    assert(Math.abs(saved.lat - PIN.latitude) < 0.01 && Math.abs(saved.lng - PIN.longitude) < 0.01, 'pin near the GPS fix');
    assert(String(saved.lat).split('.')[1].length >= 5, 'precise latitude kept');
    await page.locator('[data-tb-co-place]').click();
    await page.waitForURL(/\/account\/orders\/[^?]+\?placed=1/, { timeout: 20000 }).catch(async (e) => {
      throw new Error('order not placed: ' + await page.locator('[data-tb-co-error]').innerText().catch(() => '?') + ' state=' + await page.evaluate(() => JSON.stringify({ branch: TB.DATA.branch, area: TB.area() })));
    });
    const orderId = /\/account\/orders\/([^?]+)/.exec(page.url())[1];
    const order = await sf('/api/storefront/orders/' + orderId, { headers: { Authorization: 'Bearer ' + customer.access_token } });
    const o = order.body.order || order.body;
    const da = typeof o.delivery_address === 'string' ? JSON.parse(o.delivery_address) : o.delivery_address;
    assert(da && Math.abs(da.lat - saved.lat) < 1e-6 && Math.abs(da.lng - saved.lng) < 1e-6, 'order carries the pin: ' + JSON.stringify(da));
    assert.strictEqual(o.order_type, 'delivery');
    assert.deepStrictEqual(page.errors, []);
    await ctx.close();
  });

  await test('Locate me: permission denied → clear message, pin still usable', async () => {
    const { ctx, page } = await newPage(browser, { viewport: { width: 1280, height: 900 } });
    await ctx.clearPermissions();
    await page.addInitScript(() => { localStorage.setItem('tb_branch_chosen', 'true'); localStorage.setItem('tq_storefront_order_type', 'pickup'); });
    await page.goto(SF + '/menu', { waitUntil: 'networkidle' });
    await page.evaluate(() => { navigator.geolocation.getCurrentPosition = (ok, err) => setTimeout(() => err({ code: 1, message: 'denied' }), 50); });
    await page.evaluate(() => window.TB.locate({ onConfirm: () => {} }));
    await page.locator('[data-mp-status]').filter({ hasText: 'blocked for this site' }).waitFor();
    // Tap on the map moves the pin and checks it.
    const map = page.locator('[data-mp-map]'); const b = await map.boundingBox();
    await page.mouse.click(b.x + b.width * 0.4, b.y + b.height * 0.5);
    await page.locator('[data-mp-check]').filter({ hasText: /deliver/ }).waitFor();
    assert.deepStrictEqual(page.errors, []);
    await ctx.close();
  });

  // ── Fixture pages (feature objects present) ─────────────────────────
  const fx = FIX && fs.existsSync(path.join(FIX, 'menu.html'));

  await test('allergen filter hides dishes and pre-fills the allergy note', async () => {
    assert(fx, 'FIXTURES not set');
    const { ctx, page } = await newPage(browser, { viewport: { width: 1280, height: 900 } });
    await fixture(page, '/menu');
    const items = page.locator('[data-tb-menu-item]');
    const visible = async () => items.evaluateAll((els) => els.filter((e) => e.offsetParent !== null).length);
    const before = await visible();
    assert(before >= 3, 'menu items visible: ' + before);
    await page.locator('[data-tb-allergen-filter] summary').click();
    await page.locator('[data-tb-allergen-filter] input[value="milk"]').check();
    assert.strictEqual(await visible(), before - 2, 'two dishes contain milk');
    await page.locator('[data-tb-allergen-filter] input[value="peanuts"]').check();
    assert.strictEqual(await visible(), before - 3);
    assert.match(await page.locator('[data-tb-af-summary]').innerText(), /3 dishes hidden/);
    assert.strictEqual(await page.locator('[data-tb-af-count]').innerText(), '2');
    await page.screenshot({ path: path.join(SHOTS, 'allergen-filter-desktop.png') });
    // Diet: halal only.
    await page.locator('[data-tb-allergen-filter] [data-tb-af-clear]').click();
    await page.locator('[data-tb-allergen-filter] input[value="vegetarian"]').check();
    assert.strictEqual(await visible(), 1);
    // Remembered, and the checkout pre-ticks the declared allergy.
    await page.locator('[data-tb-allergen-filter] [data-tb-af-clear]').click();
    await page.locator('[data-tb-allergen-filter] input[value="peanuts"]').check();
    await page.evaluate(() => localStorage.setItem('tb_cart_v1', JSON.stringify([{ id: 'p-smash', key: 'p-smash||', name: 'Classic Smash', unit: 85000, qty: 1, mods: [] }])));
    await page.goto('http://fixture.test/cart', { waitUntil: 'networkidle' });
    assert.strictEqual(await page.locator('[data-tb-co-allergy] input[value="peanuts"]').isChecked(), true);
    assert.deepStrictEqual(page.errors, []);
    await ctx.close();
  });

  await test('booking flow: guests → date → time → hand-off to /book', async () => {
    assert(fx, 'FIXTURES not set');
    const { ctx, page } = await newPage(browser);
    const calls = [];
    await fixture(page, '/', {
      'GET /api/storefront/bookings/availability': (req, u) => { calls.push(u.search); return { body: { date: u.searchParams.get('date'), party_size: +u.searchParams.get('party_size'), bookable: true, slots: [
        { time: '18:00', available: true }, { time: '18:15', available: false, reason: 'full' }, { time: '18:30', available: true }, { time: '19:00', available: true }] } }; },
    });
    const sec = page.locator('[data-tb-book]');
    await sec.scrollIntoViewIfNeeded();
    await sec.locator('[data-party="4"]').click();
    await sec.locator('.tb-book__date').nth(1).click();
    await sec.locator('[data-time="18:30"]').waitFor({ timeout: 5000 }).catch(async () => { throw new Error('times: ' + await sec.locator('[data-tb-book-times]').innerHTML() + ' calls=' + calls.join(' ')); });
    await sec.locator('[data-time="18:30"]').click();
    assert.strictEqual(await sec.locator('[data-time]').count(), 3, 'unavailable slot hidden');
    const href = await sec.locator('[data-tb-book-go]').getAttribute('href');
    assert.match(href, /^\/book\?branch=b-1&party=4&date=\d{4}-\d{2}-\d{2}&time=18:30$/);
    assert(calls.some((q) => /party_size=4/.test(q)), 'availability asked with the party size');
    assert.strictEqual(await sec.locator('[data-time="18:30"]').getAttribute('aria-checked'), 'true');
    await sec.screenshot({ path: path.join(SHOTS, 'booking-phone.png') });
    assert.deepStrictEqual(page.errors, []);
    await ctx.close();
  });

  const rewardsMocks = {
    'GET /api/storefront/rewards/me': { body: { enabled: true, member: { id: 'm1', name: 'Sam' }, balance: { unit: 'credit', balance: 12.5, available: 10.5, pending: 2, display: '£12.50', pending_display: '£2.00' },
      expiring_soon: { amount: 1.5, display: '£1.50', expires_at: '2026-12-20T00:00:00Z' }, tier: { name: 'Silver', multiplier: 1, color: '#94a3b8' },
      next_tier: { name: 'Gold', min_spend: 250, spend_so_far: 160, remaining: 90, progress: 0.64 } } },
    'GET /api/storefront/rewards/me/history': { body: { entries: [
      { id: 'e1', type: 'earn', label: 'Earned on order #1042', amount: 1.2, display: '+£1.20', order_id: 'o-1042', order_number: 1042, created_at: '2026-11-28T19:00:00Z', available_at: '2026-12-01T19:00:00Z', pending: true },
      { id: 'e2', type: 'redeem', label: 'Used on order #1031', amount: -5, display: '−£5.00', order_id: 'o-1031', order_number: 1031, created_at: '2026-11-20T12:00:00Z', available_at: '2026-11-20T12:00:00Z' },
      { id: 'e3', type: 'expire', label: 'Expired', amount: -0.4, display: '−£0.40', created_at: '2026-10-02T00:00:00Z', available_at: '2026-10-02T00:00:00Z' },
      { id: 'e4', type: 'signup_bonus', label: 'Welcome bonus', amount: 2, display: '+£2.00', created_at: '2026-09-01T10:00:00Z', available_at: '2026-09-01T10:00:00Z' }] } },
    'GET /api/storefront/rewards/me/rewards': { body: { rewards: [{ type: 'voucher', title: 'Free dessert', description: 'Any dessert, on us', expires_at: '2026-12-31T00:00:00Z', apply: { discount_code: 'DESSERT-7Q' } }] } },
  };

  await test('My rewards page with loyalty data', async () => {
    assert(fx, 'FIXTURES not set');
    for (const [name, vp] of [['phone', { width: 390, height: 844 }], ['desktop', { width: 1280, height: 900 }]]) {
      const { ctx, page } = await newPage(browser, { viewport: vp, dpr: 2 });
      await page.addInitScript(() => localStorage.setItem('tastiqo_customer_tokens', JSON.stringify({ access_token: 'x', refresh_token: 'y', customer: { email: 'sam@example.test' } })));
      await fixture(page, '/account/rewards', rewardsMocks);
      await page.locator('[data-testid=rewards-balance]').waitFor();
      assert.strictEqual(await page.locator('[data-testid=rewards-balance]').innerText(), '£12.50');
      assert.match(await page.locator('.tb-rw__hero').innerText(), /£2\.00 on its way[\s\S]*£90\.00 to Gold[\s\S]*£1\.50 expires/);
      assert.strictEqual(await page.locator('.tb-rw__bar').getAttribute('aria-valuenow'), '64');
      assert.strictEqual(await page.locator('.tb-rw__entry').count(), 4);
      assert.strictEqual(await page.locator('.tb-rw__entry a[href="/account/orders/o-1042"]').count(), 1);
      assert.match(await page.locator('[data-tb-rw-rewards]').innerText(), /Free dessert/);
      // Header chip.
      assert.strictEqual(await page.locator('header [data-tb-loyalty-balance]').innerText(), '£12.50');
      await page.screenshot({ path: path.join(SHOTS, 'rewards-' + name + '.png'), fullPage: true });
      // "Use on my order" stores the intent for checkout.
      await page.locator('[data-tb-use-reward="0"]').click();
      await page.waitForURL(/\/cart$/);
      assert.strictEqual(await page.evaluate(() => sessionStorage.getItem('tb_pricing_intent')), '{"discount_code":"DESSERT-7Q"}');
      assert.deepStrictEqual(page.errors, []);
      await ctx.close();
    }
  });

  await test('checkout: promo code + rewards → quote adjustments and "you\'ll earn"', async () => {
    assert(fx, 'FIXTURES not set');
    const { ctx, page } = await newPage(browser, { viewport: { width: 1280, height: 900 } });
    let lastQuote = null, lastOrder = null;
    await page.addInitScript(() => {
      localStorage.setItem('tastiqo_customer_tokens', JSON.stringify({ access_token: 'x', refresh_token: 'y', customer: { email: 'sam@example.test', full_name: 'Sam', phone: '07700900123' } }));
      localStorage.setItem('tb_cart_v1', JSON.stringify([{ id: 'p-smash', key: 'p-smash||', name: 'Classic Smash', unit: 85000, qty: 2, mods: [] }]));
      localStorage.setItem('tq_storefront_order_type', 'pickup');
    });
    await fixture(page, '/cart', Object.assign({}, rewardsMocks, {
      'GET /api/storefront/customer/addresses': { body: [] },
      'POST /api/storefront/checkout/quote': (req) => {
        lastQuote = JSON.parse(req.postData());
        const adj = [];
        if (lastQuote.pricing && lastQuote.pricing.discount_code === 'WELCOME10') adj.push({ stage: 'code', kind: 'discount', code: 'WELCOME10', label: '10% off your first order', amount: -1.7 });
        if (lastQuote.pricing && lastQuote.pricing.loyalty_redeem) adj.push({ stage: 'loyalty', kind: 'discount', label: 'Rewards credit', amount: -5 });
        const rejected = lastQuote.pricing && lastQuote.pricing.discount_code === 'BOGUS' ? [{ what: 'code', code: 'BOGUS', reason: 'invalid_code', message: 'That code does not exist.' }] : [];
        const total = 17 + adj.reduce((s, a) => s + a.amount, 0);
        return { body: { currency: 'GBP', subtotal: 17, discount_amount: -adj.reduce((s, a) => s + a.amount, 0), delivery_fee: 0, total, tendered: 0, amount_due: total, adjustments: adj, rejected, loyalty_earn_estimate: Math.round(total * 5) / 100 } };
      },
      'POST /api/storefront/orders': (req) => { lastOrder = JSON.parse(req.postData()); return { status: 201, body: { id: 'ord-1' } }; },
      'GET /api/storefront/orders/ord-1': { body: { id: 'ord-1', status: 'pending', order_type: 'pickup', items: [], total: 10.3 } },
    }));
    await page.locator('[data-tb-promo-form] input').fill('bogus');
    await page.locator('[data-tb-promo-form] button').click();
    await page.locator('[data-tb-promo-msg].is-bad').filter({ hasText: 'does not exist' }).waitFor();
    await page.locator('[data-tb-promo-form] input').fill('welcome10');
    await page.locator('[data-tb-promo-form] button').click();
    await page.locator('[data-tb-promo-msg].is-ok').waitFor();
    await page.locator('[data-tb-rw-use]').check();
    await page.waitForFunction(() => document.querySelector('[data-tb-co-total]').textContent === '£10.30');
    assert.match(await page.locator('[data-tb-co-adjustments]').innerText(), /10% off your first order[\s\S]*−£1\.70[\s\S]*Rewards credit[\s\S]*−£5\.00/);
    assert.match(await page.locator('[data-tb-co-earn]').innerText(), /earn\s+£0\.52 credit/);
    assert.deepStrictEqual(lastQuote.pricing, { discount_code: 'WELCOME10', loyalty_redeem: { max: true } });
    await page.locator('[data-tb-co-allergy-wrap] summary').click();
    await page.locator('[data-tb-co-allergy] input[value="sesame"]').check();
    await page.locator('[data-tb-allergy-note]').fill('Severe sesame allergy');
    await page.screenshot({ path: path.join(SHOTS, 'checkout-offers-desktop.png'), fullPage: true });
    await page.locator('[data-tb-co-place]').click();
    await page.waitForURL(/account\/orders\/ord-1/);
    assert.deepStrictEqual(lastOrder.pricing, { discount_code: 'WELCOME10', loyalty_redeem: { max: true } });
    assert.deepStrictEqual(lastOrder.allergy, { allergens: ['sesame'], note: 'Severe sesame allergy' });
    assert.deepStrictEqual(page.errors, []);
    await ctx.close();
  });

  await test('QR table mode bar from the tq_table_mode cookie', async () => {
    assert(fx, 'FIXTURES not set');
    const { ctx, page } = await newPage(browser);
    await ctx.addCookies([{ name: 'tq_table_mode', value: encodeURIComponent(JSON.stringify({ table: '7', label: '', branch: 'Gulberg' })), domain: 'fixture.test', path: '/' }]);
    await fixture(page, '/', { 'GET /api/storefront/table/bill': { body: { remaining_minor: 2813, closed: false } } });
    await page.locator('[data-tb-table-bar]:not([hidden])').waitFor();
    assert.strictEqual(await page.locator('[data-tb-table-label]').innerText(), 'Table 7 · Dine-in · Gulberg');
    await page.locator('[data-tb-table-bill]:not([hidden])').waitFor();
    assert.match(await page.locator('[data-tb-table-bill]').innerText(), /28\.13 to pay/);
    assert.strictEqual(await page.locator('.tb-orderpanel [data-tb-set-mode]').first().isVisible().catch(() => false), false, 'delivery/pickup hidden');
    await page.screenshot({ path: path.join(SHOTS, 'table-mode-phone.png') });
    assert.deepStrictEqual(page.errors, []);
    await ctx.close();
  });

  await browser.close();
  const failed = results.filter((r) => !r.ok);
  console.log('\n' + (results.length - failed.length) + ' passed, ' + failed.length + ' failed');
  process.exit(failed.length ? 1 : 0);
})();
