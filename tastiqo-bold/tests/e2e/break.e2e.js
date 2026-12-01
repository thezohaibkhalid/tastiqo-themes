/* eslint-disable no-console */
// "Try to break it" browser tests for tastiqo-bold against the live local
// storefront (same environment as storefront.e2e.js).
//   node tests/e2e/break.e2e.js
const { chromium } = require('playwright');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');

const THEME = path.resolve(__dirname, '..', '..');
const SF = process.env.STOREFRONT || 'http://zohaib-khalid.localhost:9200';
const API = process.env.API || 'http://localhost:9200';
const EMAILS = process.env.EMAIL_LOG_DIR || '';
const SHOTS = process.env.SHOTS || path.join(THEME, 'docs', 'screenshots');
const PIN = { latitude: 24.8152, longitude: 67.0311, accuracy: 25 };
const BLANK_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');
// Fixture ids (busy-restaurant seed): Clifton area and branch.
const CLIFTON_AREA = process.env.CLIFTON_AREA || '2bb45b2f-b5a6-ad27-d1be-54f69671d8cc';
const CLIFTON_BRANCH = process.env.CLIFTON_BRANCH || '8aeadb86-dbbc-effe-a361-02c02683ee96';

const results = [];
async function test(name, fn) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  try { await fn(); results.push({ name, ok: true }); console.log('  ✓ ' + name); }
  catch (e) { results.push({ name, ok: false }); console.log('  ✗ ' + name + '\n    ' + String(e && e.stack || e).split('\n').slice(0, 4).join('\n    ')); }
}
function sf(p, opts = {}) {
  const u = new URL(SF + p), api = new URL(API);
  return new Promise((resolve, reject) => {
    const req = http.request({ host: api.hostname, port: api.port, path: u.pathname + u.search, method: opts.method || 'GET', headers: Object.assign({ Host: u.host }, opts.headers || {}) }, (res) => {
      let t = ''; res.on('data', (c) => { t += c; });
      res.on('end', () => { let b = null; try { b = t ? JSON.parse(t) : null; } catch (e) { b = t; } resolve({ status: res.statusCode, body: b }); });
    });
    req.on('error', reject); if (opts.body) req.write(opts.body); req.end();
  });
}
async function otpFor(email) {
  const slug = email.replace('@', '_at_');
  let files = [];
  for (let i = 0; i < 50 && !files.length; i++) {
    files = fs.readdirSync(EMAILS).filter((f) => f.includes('customer_otp_' + slug) && f.endsWith('.html')).sort();
    if (!files.length) await new Promise((r) => setTimeout(r, 200));
  }
  return /<title>(\d{6}) /.exec(fs.readFileSync(path.join(EMAILS, files[files.length - 1]), 'utf8'))[1];
}
async function signIn(page, email) {
  await sf('/api/storefront/customer/auth/initiate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, full_name: 'E2E Break' }) });
  const r = await sf('/api/storefront/customer/auth/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, otp: await otpFor(email) }) });
  assert.strictEqual(r.status, 200);
  await page.addInitScript((t) => { localStorage.setItem('tastiqo_customer_tokens', JSON.stringify(t)); }, { access_token: r.body.access_token, refresh_token: r.body.refresh_token, customer: r.body.customer });
  return r.body;
}
async function newPage(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, ...(opts.geo ? { geolocation: opts.geo, permissions: ['geolocation'] } : {}) });
  await ctx.route(/tile\.openstreetmap\.org/, (r) => r.fulfill({ status: 200, contentType: 'image/png', body: BLANK_PNG }));
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  return { ctx, page };
}
async function openPicker(page, geoImpl) {
  await page.addInitScript(() => { localStorage.setItem('tb_branch_chosen', 'true'); localStorage.setItem('tq_storefront_order_type', 'pickup'); });
  await page.goto(SF + '/menu', { waitUntil: 'networkidle' });
  if (geoImpl) await page.evaluate(geoImpl);
  await page.evaluate(() => window.TB.locate({ onConfirm: (r) => { window.__picked = r; } }));
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch();
  console.log('tastiqo-bold break tests');

  await test('location timed out → clear message', async () => {
    const { ctx, page } = await newPage(browser);
    await openPicker(page, () => { navigator.geolocation.getCurrentPosition = (ok, err) => setTimeout(() => err({ code: 3 }), 50); });
    await page.locator('[data-mp-status]').filter({ hasText: 'took too long' }).waitFor();
    await ctx.close();
  });

  await test('inaccurate fix (3 km) → says roughly, asks to drag the pin', async () => {
    const { ctx, page } = await newPage(browser, { geo: { latitude: 24.8152, longitude: 67.0311, accuracy: 3000 } });
    await openPicker(page);
    await page.locator('[data-mp-status]').filter({ hasText: 'roughly (within 3000 m)' }).waitFor();
    await ctx.close();
  });

  await test('pin outside the delivery area → cannot confirm, says why', async () => {
    const { ctx, page } = await newPage(browser, { geo: { latitude: 31.5204, longitude: 74.3587, accuracy: 20 } });
    await openPicker(page);
    await page.locator('[data-mp-check].is-bad').waitFor();
    assert.match(await page.locator('[data-mp-check]').innerText(), /don't deliver to this spot/);
    assert.strictEqual(await page.locator('[data-mp-confirm]').isDisabled(), true);
    await page.locator('dialog.tb-mappick').screenshot({ path: path.join(SHOTS, 'locate-me-outside-area.png') });
    await ctx.close();
  });

  await test('geocoder down → address can still be typed, delivery still checked', async () => {
    const { ctx, page } = await newPage(browser, { geo: PIN });
    await page.route('**/api/storefront/geo/reverse*', (r) => r.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'the map service is not responding, please type your address', error_code: 'geocoder_unavailable' }) }));
    await openPicker(page);
    await page.locator('[data-mp-addr]').filter({ hasText: 'type your address' }).waitFor();
    await page.locator('[data-mp-check].is-ok').waitFor();
    await page.locator('[data-mp-confirm]').click();
    const picked = await page.evaluate(() => window.__picked);
    assert(picked && picked.lat && !picked.address, 'pin kept without an address');
    assert.deepStrictEqual(page.errors, []);
    await ctx.close();
  });

  await test('geo API missing (older server) → picker still lets the customer continue', async () => {
    const { ctx, page } = await newPage(browser, { geo: PIN });
    await page.route('**/api/storefront/geo/**', (r) => r.fulfill({ status: 404, body: '' }));
    await openPicker(page);
    await page.locator('[data-mp-confirm]:not([disabled])').waitFor();
    assert.deepStrictEqual(page.errors, []);
    await ctx.close();
  });

  await test('server refuses an order whose saved pin is far from the chosen area', async () => {
    const email = 'e2e.far.' + Date.now() + '@example.test';
    const { ctx, page } = await newPage(browser);
    const c = await signIn(page, email);
    const auth = { Authorization: 'Bearer ' + c.access_token, 'Content-Type': 'application/json' };
    const addr = await sf('/api/storefront/customer/addresses', { method: 'POST', headers: auth, body: JSON.stringify({ label: 'Far', address_line1: '1 Mall Road', city: 'Lahore', lat: 31.5204, lng: 74.3587 }) });
    assert.strictEqual(addr.status, 201, JSON.stringify(addr.body));
    const ctxJSON = await sf('/api/storefront/context');
    const items = [].concat(...ctxJSON.body.menu_categories.map((x) => x.items));
    const item = items.find((i) => !i.hasModifiers && i.isAvailable);
    const order = await sf('/api/storefront/orders', { method: 'POST', headers: Object.assign({ 'Idempotency-Key': 'far-' + Date.now() }, auth), body: JSON.stringify({ branch_id: CLIFTON_BRANCH, order_type: 'delivery', payment_method: 'cash', address_id: addr.body.id, delivery_area_id: CLIFTON_AREA, items: [{ product_id: item.id, quantity: 3 }] }) });
    assert.strictEqual(order.status, 400, JSON.stringify(order.body));
    assert.match(order.body.error, /pin is [\d.]+ km from Clifton/);
    await ctx.close();
  });

  await test('double-click Place order → exactly one order', async () => {
    const email = 'e2e.double.' + Date.now() + '@example.test';
    const { ctx, page } = await newPage(browser);
    const c = await signIn(page, email);
    await page.addInitScript(() => { localStorage.setItem('tb_branch_chosen', 'true'); localStorage.setItem('tq_storefront_order_type', 'pickup'); });
    await page.goto(SF + '/menu', { waitUntil: 'networkidle' });
    for (const b of await page.$$('[data-tq-add]')) {
      const hasMods = await b.evaluate((el) => !!el.parentNode.querySelector('script[data-tq-mods]'));
      if (!hasMods && await b.isVisible()) { await b.click(); await b.click(); await b.click(); break; }
    }
    await page.goto(SF + '/cart', { waitUntil: 'networkidle' });
    await page.locator('[data-tb-co-phone]').fill('03001234567');
    await page.locator('[data-tb-co-place]').dblclick();
    await page.waitForURL(/account\/orders\//, { timeout: 20000 });
    await new Promise((r) => setTimeout(r, 800));
    const list = await sf('/api/storefront/orders?limit=10&offset=0', { headers: { Authorization: 'Bearer ' + c.access_token } });
    const orders = Array.isArray(list.body) ? list.body : (list.body.orders || list.body.data || []);
    assert.strictEqual(orders.length, 1, 'orders: ' + orders.length);
    await ctx.close();
  });

  await test('slow 3G → homepage usable, dishes server-rendered', async () => {
    const { ctx, page } = await newPage(browser);
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: 400 * 1024 / 8, uploadThroughput: 400 * 1024 / 8 });
    await page.addInitScript(() => { localStorage.setItem('tb_branch_chosen', 'true'); localStorage.setItem('tq_storefront_order_type', 'pickup'); });
    const t0 = Date.now();
    await page.goto(SF + '/', { waitUntil: 'domcontentloaded', timeout: 60000 });
    const dcl = Date.now() - t0;
    await page.waitForLoadState('load', { timeout: 120000 });
    console.log('    slow 3G: DOMContentLoaded ' + dcl + ' ms, load ' + (Date.now() - t0) + ' ms');
    assert(await page.locator('[data-tq-add]').first().isVisible(), 'dishes visible');
    assert.deepStrictEqual(page.errors, []);
    await ctx.close();
  });

  await test('JavaScript off → menu, dish and cart pages still make sense', async () => {
    const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    await page.goto(SF + '/menu', { waitUntil: 'load' });
    const dishes = await page.locator('.tq-card__title a').count();
    assert(dishes > 10, 'dishes listed without JS: ' + dishes);
    const href = await page.locator('.tq-card__title a').first().getAttribute('href');
    await page.goto(SF + href, { waitUntil: 'load' });
    assert(await page.locator('h1').isVisible());
    await page.goto(SF + '/cart', { waitUntil: 'load' });
    assert.match(await page.content(), /Please turn on JavaScript to order online/);
    await ctx.close();
  });

  await test('CSP: security-branch baseline + a stricter future policy → features run without violations', async () => {
    // uk security-fixes storefront CSP: frame-ancestors 'self'; object-src 'none'; base-uri 'self'.
    // Also try the stricter policy a later release may add (scripts and XHR same-origin only).
    const policy = "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; script-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data: https: http://localhost:9291";
    const { ctx, page } = await newPage(browser, { geo: PIN });
    const violations = [];
    page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) violations.push(m.text()); });
    await page.route(SF + '/**', async (route) => {
      if (route.request().resourceType() !== 'document') return route.continue();
      const u = new URL(route.request().url());
      const res = await route.fetch({ url: API + u.pathname + u.search, headers: Object.assign({}, route.request().headers(), { host: u.host }) });
      return route.fulfill({ response: res, headers: Object.assign({}, res.headers(), { 'content-security-policy': policy }) });
    });
    await openPicker(page);
    await page.locator('[data-mp-check].is-ok').waitFor();
    await page.goto(SF + '/cart', { waitUntil: 'networkidle' });
    assert.deepStrictEqual(violations, []);
    assert.deepStrictEqual(page.errors, []);
    await ctx.close();
  });

  await browser.close();
  const failed = results.filter((r) => !r.ok);
  console.log('\n' + (results.length - failed.length) + ' passed, ' + failed.length + ' failed');
  process.exit(failed.length ? 1 : 0);
})();
