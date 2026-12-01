/* =================================================================
   TapToBite Bold — "Locate me" map picker (loaded on demand by
   features.js the first time a customer taps "Use my current location").
   No libraries: a small raster-tile map (Web Mercator), a draggable pin,
   keyboard support, then the server does the rest:
     GET  /api/storefront/geo/reverse?lat&lng   → address (no key in the browser)
     POST /api/storefront/geo/check {lat,lng}   → delivery area + branch
   The exact pin (7 decimals) is what gets saved with the address.
   ================================================================= */
(function () {
  'use strict';
  if (window.TBMap) return;
  var d = document, TB = window.TB || {};
  var TILE = 256, MINZ = 3, MAXZ = 19;
  var DATA = TB.DATA || {};
  var tileURL = DATA.map_tiles || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  var tileAttr = DATA.map_attribution || '© OpenStreetMap contributors';
  function esc(s) { return TB.esc ? TB.esc(s) : String(s); }

  function lng2x(lng, z) { return (lng + 180) / 360 * TILE * Math.pow(2, z); }
  function lat2y(lat, z) { var r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * TILE * Math.pow(2, z); }
  function x2lng(x, z) { return x / (TILE * Math.pow(2, z)) * 360 - 180; }
  function y2lat(y, z) { var n = Math.PI - 2 * Math.PI * y / (TILE * Math.pow(2, z)); return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); }
  function r7(v) { return Math.round(v * 1e7) / 1e7; }

  var dlg, mapEl, tilesEl, pinEl, accEl, statusEl, addrEl, checkEl, confirmBtn, opts, state, lookupT, seq = 0;

  function build() {
    dlg = d.createElement('dialog');
    dlg.className = 'tb-modal tb-mappick';
    dlg.setAttribute('aria-labelledby', 'tb-mappick-title');
    dlg.innerHTML =
      '<div class="tb-modal__panel tb-mappick__panel">' +
        '<div class="tb-modal__head"><h2 class="tb-modal__title" id="tb-mappick-title">Set your delivery pin</h2>' +
        '<button type="button" class="tb-iconbtn" data-tb-close aria-label="Close"><svg class="tb-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>' +
        '<p class="tb-mappick__intro" data-mp-intro>We\'ll ask your browser for your location once, only to place the pin. Nothing is shared until you confirm.</p>' +
        '<div class="tb-mappick__map" data-mp-map tabindex="-1">' +
          '<div class="tb-mappick__tiles" data-mp-tiles></div>' +
          '<div class="tb-mappick__acc" data-mp-acc hidden></div>' +
          '<button type="button" class="tb-mappick__pin" data-mp-pin aria-label="Delivery pin. Drag it, or use the arrow keys, to the door you want us at." aria-describedby="tb-mappick-addr"><svg viewBox="0 0 32 44" aria-hidden="true"><path d="M16 43s14-15.5 14-26A14 14 0 0 0 2 17c0 10.5 14 26 14 26z"/><circle cx="16" cy="16" r="5.5"/></svg></button>' +
          '<div class="tb-mappick__zoom"><button type="button" data-mp-zoom="1" aria-label="Zoom in">+</button><button type="button" data-mp-zoom="-1" aria-label="Zoom out">−</button></div>' +
          '<button type="button" class="tb-mappick__me" data-mp-locate aria-label="Use my current location"><svg class="tb-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.5"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/><circle cx="12" cy="12" r="7"/></svg></button>' +
          '<span class="tb-mappick__attr">' + esc(tileAttr) + '</span>' +
        '</div>' +
        '<p class="tb-mappick__status" role="status" aria-live="polite" data-mp-status></p>' +
        '<div class="tb-mappick__result">' +
          '<p class="tb-mappick__addr" id="tb-mappick-addr" data-mp-addr>Move the pin to your door.</p>' +
          '<p class="tb-mappick__check" data-mp-check></p>' +
        '</div>' +
        '<div class="tb-mappick__foot">' +
          '<button type="button" class="tb-btn tb-btn--secondary" data-mp-locate>Use my current location</button>' +
          '<button type="button" class="tb-btn tb-btn--primary" data-mp-confirm disabled>Confirm this pin</button>' +
        '</div>' +
      '</div>';
    d.body.appendChild(dlg);
    mapEl = dlg.querySelector('[data-mp-map]'); tilesEl = dlg.querySelector('[data-mp-tiles]'); pinEl = dlg.querySelector('[data-mp-pin]');
    accEl = dlg.querySelector('[data-mp-acc]'); statusEl = dlg.querySelector('[data-mp-status]'); addrEl = dlg.querySelector('[data-mp-addr]');
    checkEl = dlg.querySelector('[data-mp-check]'); confirmBtn = dlg.querySelector('[data-mp-confirm]');
    bindMap(); bindPin();
    dlg.addEventListener('click', function (e) {
      var z = e.target.closest('[data-mp-zoom]'); if (z) { zoomBy(+z.getAttribute('data-mp-zoom')); return; }
      if (e.target.closest('[data-mp-locate]')) { locate(); return; }
      if (e.target.closest('[data-mp-confirm]')) { confirm(); }
    });
    dlg.addEventListener('close', function () { if (state) state.open = false; });
  }

  // ── Map state & rendering ───────────────────────────────────────────
  // state: { z, cx, cy (world px of the map centre), px, py (world px of the pin) }
  function size() { return { w: mapEl.clientWidth || 320, h: mapEl.clientHeight || 280 }; }
  function render() {
    var s = size(), z = state.z, n = Math.pow(2, z);
    var left = state.cx - s.w / 2, top = state.cy - s.h / 2;
    var x0 = Math.floor(left / TILE), y0 = Math.floor(top / TILE), x1 = Math.floor((left + s.w) / TILE), y1 = Math.floor((top + s.h) / TILE);
    var want = {}, frag = d.createDocumentFragment();
    for (var tx = x0; tx <= x1; tx++) for (var ty = y0; ty <= y1; ty++) {
      if (ty < 0 || ty >= n) continue;
      var wx = ((tx % n) + n) % n, key = z + '/' + wx + '/' + ty + '@' + tx;
      want[key] = 1;
      var img = tilesEl.querySelector('img[data-k="' + key + '"]');
      if (!img) {
        img = d.createElement('img'); img.alt = ''; img.width = TILE; img.height = TILE; img.decoding = 'async'; img.draggable = false;
        img.setAttribute('data-k', key);
        img.onerror = function () { this.classList.add('is-missing'); };
        img.src = tileURL.replace('{z}', z).replace('{x}', wx).replace('{y}', ty).replace('{s}', 'abc'.charAt((wx + ty) % 3));
        frag.appendChild(img);
      }
      img.style.transform = 'translate(' + Math.round(tx * TILE - left) + 'px,' + Math.round(ty * TILE - top) + 'px)';
    }
    tilesEl.appendChild(frag);
    Array.prototype.slice.call(tilesEl.children).forEach(function (im) { if (!want[im.getAttribute('data-k')]) im.remove(); });
    pinEl.style.transform = 'translate(' + Math.round(state.px - left) + 'px,' + Math.round(state.py - top) + 'px)';
    if (state.acc) {
      var mPerPx = 156543.03392 * Math.cos(state.lat * Math.PI / 180) / n, r = Math.max(10, state.acc / mPerPx);
      accEl.hidden = r > Math.max(s.w, s.h);
      accEl.style.width = accEl.style.height = (2 * r) + 'px';
      accEl.style.transform = 'translate(' + Math.round(lng2x(state.accLng, z) - left - r) + 'px,' + Math.round(lat2y(state.accLat, z) - top - r) + 'px)';
    } else accEl.hidden = true;
  }
  function setView(lat, lng, z) {
    state.z = Math.max(MINZ, Math.min(MAXZ, z));
    state.cx = lng2x(lng, state.z); state.cy = lat2y(lat, state.z);
    state.lat = lat; state.lng = lng; state.px = state.cx; state.py = state.cy;
    render();
  }
  function pinLatLng() { return { lat: r7(y2lat(state.py, state.z)), lng: r7(x2lng(state.px, state.z)) }; }
  function zoomBy(dz) {
    var ll = pinLatLng(), cll = { lat: y2lat(state.cy, state.z), lng: x2lng(state.cx, state.z) };
    var z = Math.max(MINZ, Math.min(MAXZ, state.z + dz)); if (z === state.z) return;
    state.z = z; state.cx = lng2x(cll.lng, z); state.cy = lat2y(cll.lat, z); state.px = lng2x(ll.lng, z); state.py = lat2y(ll.lat, z);
    render();
  }

  function bindMap() {
    var drag = null;
    mapEl.addEventListener('pointerdown', function (e) {
      if (e.target.closest('button')) return;
      drag = { x: e.clientX, y: e.clientY, cx: state.cx, cy: state.cy, moved: false };
      mapEl.setPointerCapture(e.pointerId);
    });
    mapEl.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
      state.cx = drag.cx - dx; state.cy = drag.cy - dy; render();
    });
    mapEl.addEventListener('pointerup', function (e) {
      if (!drag) return;
      var moved = drag.moved; drag = null;
      if (!moved) { // tap on the map: move the pin there
        var r = mapEl.getBoundingClientRect(), s = size();
        state.px = state.cx - s.w / 2 + (e.clientX - r.left); state.py = state.cy - s.h / 2 + (e.clientY - r.top);
        render(); pinMoved();
      }
    });
    mapEl.addEventListener('wheel', function (e) { e.preventDefault(); zoomBy(e.deltaY < 0 ? 1 : -1); }, { passive: false });
    window.addEventListener('resize', function () { if (state && state.open) render(); });
  }
  function bindPin() {
    var drag = null;
    pinEl.addEventListener('pointerdown', function (e) {
      e.stopPropagation(); drag = { x: e.clientX, y: e.clientY, px: state.px, py: state.py };
      pinEl.setPointerCapture(e.pointerId); pinEl.classList.add('is-dragging');
    });
    pinEl.addEventListener('pointermove', function (e) {
      if (!drag) return;
      state.px = drag.px + (e.clientX - drag.x); state.py = drag.py + (e.clientY - drag.y); render();
    });
    pinEl.addEventListener('pointerup', function () {
      if (!drag) return; drag = null; pinEl.classList.remove('is-dragging'); pinMoved();
    });
    pinEl.addEventListener('keydown', function (e) {
      var step = e.shiftKey ? 40 : 8, k = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
      if (e.key === '+' || e.key === '=') { zoomBy(1); e.preventDefault(); return; }
      if (e.key === '-') { zoomBy(-1); e.preventDefault(); return; }
      if (!k) return;
      e.preventDefault(); state.px += k[0]; state.py += k[1];
      var s = size(); // keep the pin in view
      if (Math.abs(state.px - state.cx) > s.w / 2 - 24) state.cx += k[0];
      if (Math.abs(state.py - state.cy) > s.h / 2 - 40) state.cy += k[1];
      render(); pinMoved();
    });
  }

  // ── Server lookups ──────────────────────────────────────────────────
  function setStatus(msg, tone) { statusEl.textContent = msg || ''; statusEl.className = 'tb-mappick__status' + (tone ? ' is-' + tone : ''); }
  function pinMoved() {
    state.address = null; state.check = null; confirmBtn.disabled = true;
    addrEl.textContent = 'Finding the address…'; checkEl.textContent = ''; checkEl.className = 'tb-mappick__check';
    clearTimeout(lookupT); lookupT = setTimeout(lookup, 450);
  }
  function json(r) { return r.text().then(function (t) { var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {} return { ok: r.ok, status: r.status, body: j }; }); }
  function lookup() {
    var p = pinLatLng(), my = ++seq;
    var lang = (DATA.locale || navigator.language || 'en');
    var rev = fetch('/api/storefront/geo/reverse?lat=' + p.lat + '&lng=' + p.lng, { credentials: 'same-origin', headers: { 'Accept-Language': lang } }).then(json).catch(function () { return { ok: false, status: 0, body: null }; });
    var chk = fetch('/api/storefront/geo/check', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p) }).then(json).catch(function () { return { ok: false, status: 0, body: null }; });
    Promise.all([rev, chk]).then(function (res) {
      if (my !== seq || !state.open) return;
      var r = res[0], c = res[1];
      state.lat = p.lat; state.lng = p.lng;
      if (r.ok && r.body && r.body.address) {
        state.address = r.body.address;
        addrEl.innerHTML = '<strong>' + esc(r.body.address.address_line1 || r.body.address.formatted) + '</strong>' +
          (r.body.address.address_line2 || r.body.address.city ? '<br><span class="tb-fine">' + esc([r.body.address.address_line2, r.body.address.city, r.body.address.postal_code].filter(Boolean).join(', ')) + '</span>' : '') +
          (r.body.address.precise ? '' : '<br><span class="tb-fine">Add your house or flat number on the next step.</span>');
      } else if (r.status === 404 || r.status === 0 || !r.body || (r.body.error_code !== 'no_address')) {
        addrEl.textContent = (r.body && r.body.error) || 'We could not look up the street here; you can type it on the next step.';
      } else {
        addrEl.textContent = r.body.error;
      }
      if (c.ok && c.body) {
        state.check = c.body;
        if (c.body.deliverable) {
          checkEl.className = 'tb-mappick__check is-ok';
          checkEl.textContent = 'We deliver here: ' + c.body.area.name + ' · from ' + c.body.branch.name +
            (c.body.delivery_fee != null && TB.money ? ' · delivery ' + (c.body.delivery_fee ? TB.money(c.body.delivery_fee) : 'free') : '') +
            (c.body.branch.is_open === false ? ' (closed right now)' : '');
          confirmBtn.disabled = false;
        } else {
          checkEl.className = 'tb-mappick__check is-bad';
          checkEl.textContent = c.body.message || 'Sorry, we don\'t deliver to this spot yet.';
          confirmBtn.disabled = true;
        }
      } else if (c.status === 404 && !c.body) {
        // Older server without the check: let the customer continue.
        confirmBtn.disabled = false;
      } else {
        checkEl.className = 'tb-mappick__check is-bad';
        checkEl.textContent = (c.body && c.body.error) || 'Could not check delivery for this spot. Please try again.';
      }
    });
  }

  function locate() {
    if (!window.isSecureContext && location.hostname !== 'localhost' && !/\.localhost$/.test(location.hostname)) {
      setStatus('Your browser only shares your location on secure (https) pages. Drag the pin to your address instead.', 'warn'); return;
    }
    if (!navigator.geolocation) { setStatus('This device cannot share its location. Drag the pin to your address instead.', 'warn'); return; }
    setStatus('Asking your browser for your location…');
    var done = false;
    navigator.geolocation.getCurrentPosition(function (pos) {
      done = true;
      var c = pos.coords;
      state.acc = c.accuracy; state.accLat = c.latitude; state.accLng = c.longitude;
      setView(c.latitude, c.longitude, c.accuracy > 500 ? 15 : 18);
      setStatus(c.accuracy > 100 ? 'Found you, roughly (within ' + Math.round(c.accuracy) + ' m). Drag the pin to your exact door.' : 'Found you. Drag the pin if it is not exactly at your door.', 'ok');
      pinMoved(); pinEl.focus();
    }, function (err) {
      done = true;
      var m = err && err.code === 1
        ? 'Location access is blocked for this site. To allow it, tap the lock or location icon in your browser\'s address bar. Or just drag the pin to your address.'
        : err && err.code === 3 ? 'Finding your location took too long. Try again outdoors or near a window, or drag the pin to your address.'
        : 'Your location is not available right now. Drag the pin to your address instead.';
      setStatus(m, 'warn');
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
    setTimeout(function () { if (!done) setStatus('Still waiting: check for a "Share location" question at the top of your screen.'); }, 4000);
  }

  function confirm() {
    if (!state || confirmBtn.disabled) return;
    var res = { lat: state.lat, lng: state.lng, address: state.address, check: state.check };
    TB.closeDialog(dlg);
    if (opts && opts.onConfirm) opts.onConfirm(res);
  }

  function defaultCenter() {
    var a = TB.area && TB.area();
    if (a && a.lat) return Promise.resolve({ lat: a.lat, lng: a.lng, z: 15 });
    return fetch('/api/storefront/service-areas/cities', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      var areas = j && j.areas_by_city ? Object.keys(j.areas_by_city).reduce(function (all, k) { return all.concat(j.areas_by_city[k]); }, []) : [];
      var first = areas.filter(function (x) { return x.lat; })[0];
      return first ? { lat: first.lat, lng: first.lng, z: 14 } : { lat: 51.5074, lng: -0.1278, z: 12 };
    }).catch(function () { return { lat: 51.5074, lng: -0.1278, z: 12 }; });
  }

  /** open({ onConfirm(res), start: {lat,lng}, autoLocate: true }) */
  function open(o) {
    opts = o || {};
    if (!dlg) build();
    state = { z: 15, cx: 0, cy: 0, px: 0, py: 0, open: true };
    setStatus(''); addrEl.textContent = 'Move the pin to your door.'; checkEl.textContent = ''; confirmBtn.disabled = true;
    TB.openDialog(dlg);
    var start = opts.start && opts.start.lat ? Promise.resolve({ lat: opts.start.lat, lng: opts.start.lng, z: 17 }) : defaultCenter();
    start.then(function (c) {
      setView(c.lat, c.lng, c.z);
      if (opts.start && opts.start.lat) pinMoved();
      if (opts.autoLocate !== false && !(opts.start && opts.start.lat)) locate();
    });
  }

  window.TBMap = { open: open, _math: { lng2x: lng2x, lat2y: lat2y, x2lng: x2lng, y2lat: y2lat } };
})();
