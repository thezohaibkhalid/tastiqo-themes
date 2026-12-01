/* =================================================================
   TapToBite Bold — feature modules (loaded after theme.js, defer).
   Each module wakes up only when its markup is on the page AND the
   backend answers; otherwise it stays hidden, so the theme keeps working
   on servers without the feature.

   · Locate me (map picker, lazy-loaded assets/map-picker.js)
   · Rewards: header balance chip, My rewards page, checkout redemption
   · Promotions: promo code, quote with adjustments, "you'll earn X"
   · Meal deals: choice flow → bundle cart line
   · Allergens: exclude filter on the menu, allergy note at checkout
   · Gift cards: balance check
   · Table bookings: party → date → time, hand-off to /book
   · QR table mode: "Table 7 · Dine-in" bar from the tq_table_mode cookie
   Contracts: docs/backend-contract-needs.md, docs/CHANGES.md.
   ================================================================= */
(function () {
  'use strict';
  function start() {
    var TB = window.TB;
    if (!TB || !TB.ready) { document.addEventListener('tb:ready', start, { once: true }); return; }
    var d = document, DATA = TB.DATA, esc = TB.esc, money = TB.money, api = TB.api, Auth = TB.Auth, store = TB.store, toast = TB.toast;
    var MINOR = DATA.minor || 100;
    function $(s, r) { return (r || d).querySelector(s); }
    function $$(s, r) { return Array.prototype.slice.call((r || d).querySelectorAll(s)); }
    function on(el, ev, fn) { if (el) el.addEventListener(ev, fn); }
    function major(n) { return money(Math.round((Number(n) || 0) * MINOR)); }
    function fmtDay(s) { try { return new Date(s).toLocaleDateString(DATA.locale || undefined, { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return ''; } }
    var F = TB.features = TB.features || {};

    /* ── Locate me ─────────────────────────────────────────────────── */
    var mapLoading = null;
    TB.locate = function (opts) {
      if (window.TBMap) { window.TBMap.open(opts); return; }
      if (opts && opts.status) opts.status.textContent = 'Opening the map…';
      if (!mapLoading) {
        mapLoading = new Promise(function (res, rej) {
          var s = d.createElement('script'); s.src = DATA.map_picker_src; s.defer = true;
          s.onload = res; s.onerror = rej; d.head.appendChild(s);
        });
      }
      mapLoading.then(function () { if (opts && opts.status) opts.status.textContent = ''; window.TBMap.open(opts); })
        .catch(function () { mapLoading = null; if (opts && opts.status) opts.status.textContent = 'The map could not load. Check your connection and try again.'; });
    };
    // "Use my location" in the delivery-area chooser.
    d.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-tb-loc-locate]');
      if (!b) return;
      e.preventDefault();
      var dlg = b.closest('dialog');
      TB.locate({ status: $('[data-tb-loc-locate-status]', dlg || d), onConfirm: function (res) {
        if (res.check && res.check.deliverable) { if (dlg) TB.closeDialog(dlg); TB.applyPinArea(res.check); toast('Delivering to ' + res.check.area.name); }
      } });
    });

    /* ── Rewards (loyalty) ─────────────────────────────────────────── */
    var LOY = DATA.loyalty || null; // {enabled, kind, unit, name} from Liquid
    var rewardsMe = null, rewardsPromise = null;
    function loadRewards(force) {
      if (!LOY || !LOY.enabled || !Auth.token()) return Promise.resolve(null);
      if (rewardsPromise && !force) return rewardsPromise;
      rewardsPromise = api('GET', '/api/storefront/rewards/me').then(function (r) {
        rewardsMe = r.ok && r.body ? r.body : null; return rewardsMe;
      }).catch(function () { return null; });
      return rewardsPromise;
    }
    function renderChip() {
      $$('[data-tb-loyalty-chip]').forEach(function (chip) {
        if (!rewardsMe || !rewardsMe.member || !rewardsMe.balance) { chip.hidden = true; return; }
        $('[data-tb-loyalty-balance]', chip).textContent = rewardsMe.balance.display;
        chip.setAttribute('aria-label', 'My rewards: ' + rewardsMe.balance.display);
        chip.hidden = false;
      });
    }
    loadRewards().then(renderChip);
    TB.onAuth(function () { loadRewards(true).then(function () { renderChip(); renderRewardsPage(); }); });

    var rp = $('[data-tb-rewards]'), historyBefore = null;
    var ENTRY = {
      earn: ['Earned', 'plus'], signup_bonus: ['Welcome bonus', 'gift'], birthday: ['Birthday treat', 'gift'], grant: ['Added by the restaurant', 'gift'],
      adjust: ['Adjusted', 'edit'], redeem: ['Used', 'minus'], expire: ['Expired', 'clock'], earn_reversal: ['Reversed (order refunded)', 'undo'],
      redeem_reversal: ['Returned (order cancelled)', 'undo'], transfer_in: ['Moved in', 'plus'], transfer_out: ['Moved out', 'minus']
    };
    function rewardsHero(me) {
      var b = me.balance || {}, s = me.stamps, html = '';
      if (s) {
        var dots = '';
        for (var i = 0; i < s.per_reward; i++) dots += '<li class="' + (i < s.collected ? 'is-on' : '') + '"><span class="tq-sr">' + (i < s.collected ? 'Stamp' : 'Empty') + '</span></li>';
        html += '<div class="tb-rw__stamps" aria-label="' + s.collected + ' of ' + s.per_reward + ' stamps"><ol role="list">' + dots + '</ol>' +
          (s.rewards_ready ? '<p class="tb-rw__ready">' + s.rewards_ready + ' reward' + (s.rewards_ready > 1 ? 's' : '') + ' ready to use</p>' : '<p class="tb-fine">' + (s.per_reward - s.collected) + ' more to your next reward</p>') + '</div>';
      }
      html = '<div class="tb-rw__balance"><span class="tb-rw__label">' + (b.unit === 'points' ? 'Your points' : b.unit === 'stamps' ? 'Your stamp card' : 'Your credit') + '</span>' +
        '<strong class="tb-rw__amount" data-testid="rewards-balance">' + esc(b.display || '') + '</strong>' +
        (b.pending ? '<span class="tb-rw__pending">+ ' + esc(b.pending_display || b.pending) + ' on its way</span>' : '') + '</div>' + html;
      if (me.tier || me.next_tier) {
        var nt = me.next_tier, pct = nt ? Math.round(Math.max(0, Math.min(1, nt.progress || 0)) * 100) : 100;
        html += '<div class="tb-rw__tier"' + (me.tier && me.tier.color ? ' style="--tier: ' + esc(me.tier.color) + '"' : '') + '>' +
          '<div class="tb-rw__tierhead"><span class="tb-rw__tiername">' + esc(me.tier ? me.tier.name : 'Member') + (me.tier && me.tier.multiplier > 1 ? ' · ' + me.tier.multiplier + '× earning' : '') + '</span>' +
          (nt ? '<span class="tb-fine">' + major(nt.remaining) + ' to ' + esc(nt.name) + '</span>' : '<span class="tb-fine">Top tier</span>') + '</div>' +
          '<div class="tb-rw__bar" role="progressbar" aria-label="Progress to ' + esc(nt ? nt.name : 'top tier') + '" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><span style="width:' + pct + '%"></span></div></div>';
      }
      if (me.expiring_soon && me.expiring_soon.amount) {
        html += '<p class="tb-rw__expiring" role="note"><svg class="tb-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg> ' +
          esc(me.expiring_soon.display) + ' expires on ' + fmtDay(me.expiring_soon.expires_at) + '. Use it on your next order.</p>';
      }
      return html;
    }
    function historyHTML(list) {
      if (!list.length) return '';
      var out = '', lastMonth = '';
      list.forEach(function (e) {
        var dt = new Date(e.created_at), m = dt.toLocaleDateString(DATA.locale || undefined, { month: 'long', year: 'numeric' });
        if (m !== lastMonth) { out += '<li class="tb-rw__month" aria-hidden="true">' + esc(m) + '</li>'; lastMonth = m; }
        var t = ENTRY[e.type] || [e.type, 'edit'], pos = Number(e.amount) > 0;
        out += '<li class="tb-rw__entry tb-rw__entry--' + esc(e.type) + (e.pending ? ' is-pending' : '') + '">' +
          '<span class="tb-rw__dot" aria-hidden="true"></span>' +
          '<div class="tb-rw__what"><strong>' + esc(e.label || t[0]) + '</strong>' +
          '<span class="tb-fine">' + fmtDay(e.created_at) +
          (e.order_id ? ' · <a href="/account/orders/' + encodeURIComponent(e.order_id) + '">Order #' + esc(e.order_number || '') + '</a>' : '') +
          (e.pending ? ' · available ' + fmtDay(e.available_at) : '') +
          (e.expires_at && pos ? ' · expires ' + fmtDay(e.expires_at) : '') + '</span></div>' +
          '<span class="tb-rw__amt ' + (pos ? 'is-plus' : 'is-minus') + '">' + esc(e.display || '') + '</span></li>';
      });
      return out;
    }
    function rewardsList(list) {
      if (!list || !list.length) return '<p class="tb-fine">No rewards or vouchers right now. Keep ordering to earn more.</p>';
      return '<ul class="tb-rw__rewards" role="list">' + list.map(function (r, i) {
        return '<li class="tb-rw__reward tb-rw__reward--' + esc(r.type) + '"><div><strong>' + esc(r.title) + '</strong>' +
          (r.description ? '<p class="tb-fine">' + esc(r.description) + '</p>' : '') +
          (r.expires_at ? '<p class="tb-fine">Use by ' + fmtDay(r.expires_at) + '</p>' : '') + '</div>' +
          (r.apply ? '<button type="button" class="tb-btn tb-btn--primary tb-btn--sm" data-tb-use-reward="' + i + '">Use on my order</button>' : '') + '</li>';
      }).join('') + '</ul>';
    }
    var rewardsCache = [];
    function renderRewardsPage() {
      if (!rp) return;
      var outEl = $('[data-tb-rw-out]', rp), inEl = $('[data-tb-rw-in]', rp), joinEl = $('[data-tb-rw-join]', rp), off = $('[data-tb-rw-off]', rp);
      if (!LOY || !LOY.enabled) { if (off) off.hidden = false; outEl.hidden = inEl.hidden = joinEl.hidden = true; return; }
      var signed = !!Auth.token();
      outEl.hidden = signed; inEl.hidden = true; joinEl.hidden = true;
      if (!signed) return;
      $('[data-tb-rw-hero]', rp).innerHTML = '<div class="tb-skel tb-skel--hero" aria-busy="true"></div>';
      loadRewards().then(function (me) {
        if (!me) { inEl.hidden = false; $('[data-tb-rw-hero]', rp).innerHTML = '<p class="tb-error">Your rewards could not be loaded. Please try again.</p>'; return; }
        if (!me.member) { joinEl.hidden = false; return; }
        inEl.hidden = false;
        $('[data-tb-rw-hero]', rp).innerHTML = rewardsHero(me);
        api('GET', '/api/storefront/rewards/me/rewards').then(function (r) {
          rewardsCache = r.ok ? (Array.isArray(r.body) ? r.body : (r.body && (r.body.rewards || r.body.data)) || []) : [];
          $('[data-tb-rw-rewards]', rp).innerHTML = rewardsList(rewardsCache);
        });
        historyBefore = null; $('[data-tb-rw-history]', rp).innerHTML = ''; loadHistory();
      });
    }
    function loadHistory() {
      var box = $('[data-tb-rw-history]', rp), more = $('[data-tb-rw-more]', rp);
      api('GET', '/api/storefront/rewards/me/history?limit=20' + (historyBefore ? '&before=' + encodeURIComponent(historyBefore) : '')).then(function (r) {
        var list = r.ok ? (Array.isArray(r.body) ? r.body : (r.body && (r.body.entries || r.body.data)) || []) : [];
        var next = r.ok && r.body && (r.body.next_before || r.body.next_cursor);
        if (!list.length && !historyBefore) { box.innerHTML = '<li class="tb-fine">Your earned and used rewards will show here.</li>'; more.hidden = true; return; }
        box.insertAdjacentHTML('beforeend', historyHTML(list));
        historyBefore = next || (list.length === 20 ? list[list.length - 1].created_at : null);
        more.hidden = !historyBefore;
      });
    }
    if (rp) {
      TB.initLogin(rp, function () { loadRewards(true).then(function () { renderChip(); renderRewardsPage(); }); });
      on($('[data-tb-rw-more]', rp), 'click', loadHistory);
      on($('[data-tb-rw-joinform]', rp), 'submit', function (e) {
        e.preventDefault();
        var f = e.target, cb = f.elements.marketing_email, err = $('[data-tb-rw-joinerr]', rp);
        var body = { marketing_email: !!(cb && cb.checked), marketing_sms: false, consent_wording: cb ? cb.parentNode.textContent.trim() : '' };
        if (f.elements.birthday && f.elements.birthday.value) body.birthday = f.elements.birthday.value;
        f.querySelector('button[type=submit]').disabled = true;
        api('POST', '/api/storefront/rewards/join', body).then(function (r) {
          f.querySelector('button[type=submit]').disabled = false;
          if (!r.ok) { err.textContent = TB.errText(r, 'Could not join right now.'); err.hidden = false; return; }
          toast('Welcome to ' + (LOY.name || 'rewards') + '!');
          rewardsMe = r.body; rewardsPromise = Promise.resolve(r.body); renderChip(); renderRewardsPage();
        });
      });
      d.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('[data-tb-use-reward]');
        if (!b) return;
        var rw = rewardsCache[+b.getAttribute('data-tb-use-reward')];
        if (!rw || !rw.apply) return;
        try { sessionStorage.setItem('tb_pricing_intent', JSON.stringify(rw.apply)); } catch (x) {}
        location.href = '/cart';
      });
      renderRewardsPage();
    }

    /* ── Checkout: quote, promo code, rewards, allergy ─────────────── */
    var co = $('[data-tb-checkout]');
    if (co) {
      var intent = {};
      try { intent = JSON.parse(sessionStorage.getItem('tb_pricing_intent') || '{}') || {}; } catch (x) { intent = {}; }
      var quote = null, quoteT = null, quoteSeq = 0, quoteBroken = false;
      var promoBox = $('[data-tb-co-promo]', co), rwBox = $('[data-tb-co-rewards]', co), adjBox = $('[data-tb-co-adjustments]', co);
      var earnEl = $('[data-tb-co-earn]', co), allergyBox = $('[data-tb-co-allergy]', co);
      function saveIntent() { try { sessionStorage.setItem('tb_pricing_intent', JSON.stringify(intent)); } catch (x) {} }
      function hasIntent() { return !!(intent.discount_code || intent.loyalty_redeem || (intent.gift_cards && intent.gift_cards.length)); }
      function cartItems() {
        return TB.Cart.items.map(function (i) {
          if (i.bundle) return { bundle: i.bundle, quantity: i.qty };
          return { product_id: i.id, quantity: i.qty, modifier_ids: (i.mods || []).map(function (m) { return m.id; }) };
        });
      }
      function requestQuote() {
        clearTimeout(quoteT);
        if (quoteBroken || !TB.Cart.count() || !DATA.branch || !DATA.branch.id) return;
        if (!(promoBox || rwBox || earnEl || TB.Cart.items.some(function (i) { return i.bundle; }))) return;
        quoteT = setTimeout(function () {
          var my = ++quoteSeq, a = TB.area();
          var body = { branch_id: DATA.branch.id, order_type: TB.mode(), items: cartItems(), pricing: intent };
          if (TB.mode() === 'delivery' && a) body.delivery_area_id = a.id;
          api('POST', '/api/storefront/checkout/quote', body).then(function (r) {
            if (my !== quoteSeq) return;
            if (r.status === 404 || r.status === 405) { quoteBroken = true; quote = null; paintQuote(); return; }
            quote = r.ok ? r.body : null;
            if (!r.ok && promoBox && intent.discount_code) promoMsg(TB.errText(r, 'That code could not be checked.'), 'bad');
            paintQuote();
          }).catch(function () {});
        }, 350);
      }
      function promoMsg(m, tone) { var el = $('[data-tb-promo-msg]', promoBox); if (el) { el.textContent = m || ''; el.className = 'tb-co-promo__msg' + (tone ? ' is-' + tone : ''); } }
      function paintQuote() {
        if (adjBox) {
          var rows = quote && quote.adjustments ? quote.adjustments.filter(function (a) { return Number(a.amount) !== 0 && a.kind !== 'charge'; }) : [];
          adjBox.innerHTML = rows.map(function (a) {
            return '<div class="tb-sumrow tb-sumrow--adj tb-sumrow--' + esc(a.stage) + '"><span>' + esc(a.label || a.code || 'Discount') + '</span><span>' + (Number(a.amount) < 0 ? '−' : '') + major(Math.abs(a.amount)) + '</span></div>';
          }).join('');
        }
        if (quote && typeof quote.total === 'number') {
          var due = typeof quote.amount_due === 'number' ? quote.amount_due : quote.total;
          $('[data-tb-co-total]', co).textContent = major(due);
          if (typeof quote.delivery_fee === 'number' && TB.mode() === 'delivery') $('[data-tb-co-fee]', co).textContent = quote.delivery_fee ? major(quote.delivery_fee) : 'Free';
        }
        if (promoBox) {
          var rej = quote && quote.rejected ? quote.rejected.filter(function (x) { return x.what === 'code'; })[0] : null;
          var ok = quote && quote.adjustments ? quote.adjustments.filter(function (x) { return x.stage === 'code'; })[0] : null;
          if (intent.discount_code) {
            if (rej) promoMsg(rej.message || 'This code cannot be used on this order.', 'bad');
            else if (ok) promoMsg(intent.discount_code + ' applied: ' + (ok.label || '') + ' (−' + major(Math.abs(ok.amount)) + ')', 'ok');
          }
          $('[data-tb-promo-remove]', promoBox).hidden = !intent.discount_code;
        }
        if (rwBox) paintRewardsBox();
        if (earnEl) {
          var est = quote && quote.loyalty_earn_estimate;
          if (est && LOY) {
            var txt = LOY.unit === 'points' ? Math.floor(est) + ' points' : LOY.unit === 'stamps' ? Math.floor(est) + ' stamp' + (est >= 2 ? 's' : '') : major(est) + ' credit';
            earnEl.innerHTML = '<svg class="tb-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5 14.6 9l5.9.8-4.3 4.1 1 5.8L12 16.9l-5.2 2.8 1-5.8L3.5 9.8 9.4 9z"/></svg> You\'ll earn <strong>' + esc(txt) + '</strong> with this order' + (Auth.token() ? '' : ' when you sign in');
            earnEl.hidden = false;
          } else earnEl.hidden = true;
        }
      }
      function paintRewardsBox() {
        var signed = !!Auth.token(), body = $('[data-tb-rw-co-body]', rwBox);
        rwBox.hidden = !LOY || !LOY.enabled;
        if (rwBox.hidden) return;
        if (!signed) { body.innerHTML = '<p class="tb-fine">Sign in at step 3 to use your ' + esc(LOY.name || 'rewards') + ' and earn on this order.</p>'; return; }
        loadRewards().then(function (me) {
          if (!me || !me.member) { body.innerHTML = '<p class="tb-fine">Join ' + esc(LOY.name || 'our rewards') + ' to earn on this order. <a href="/account/rewards">Join free</a></p>'; return; }
          var b = me.balance || {}, using = !!intent.loyalty_redeem;
          if (!(b.available > 0) && !(me.stamps && me.stamps.rewards_ready)) { body.innerHTML = '<p class="tb-fine">You have ' + esc(b.display || 'nothing') + ' to use yet. This order still earns.</p>'; return; }
          var used = quote && quote.adjustments ? quote.adjustments.filter(function (a) { return a.stage === 'loyalty'; })[0] : null;
          var rej = quote && quote.rejected ? quote.rejected.filter(function (x) { return x.what === 'loyalty'; })[0] : null;
          var label = me.stamps && me.stamps.rewards_ready ? 'Use my free reward' : 'Use my ' + (b.unit === 'points' ? 'points' : 'credit') + ' (' + esc(b.display) + ' available)';
          body.innerHTML = '<label class="tb-opt tb-opt--switch"><input type="checkbox" data-tb-rw-use' + (using ? ' checked' : '') + '><span class="tb-opt__label">' + label + '</span>' +
            (used ? '<span class="tb-opt__price">−' + major(Math.abs(used.amount)) + '</span>' : '') + '</label>' +
            (rej ? '<p class="tb-fine tb-co-promo__msg is-bad">' + esc(rej.message || 'Cannot be used on this order.') + '</p>' : '') +
            (LOY.max_redeem_percent ? '<p class="tb-fine">Up to ' + LOY.max_redeem_percent + '% of an order can be paid with rewards.</p>' : '');
        });
      }
      if (promoBox) {
        var pf = $('[data-tb-promo-form]', promoBox);
        if (intent.discount_code) pf.elements.code.value = intent.discount_code;
        on(pf, 'submit', function (e) {
          e.preventDefault();
          var code = pf.elements.code.value.trim().toUpperCase().replace(/\s+/g, '');
          if (!code) { promoMsg('Type your code first.', 'bad'); pf.elements.code.focus(); return; }
          intent.discount_code = code; saveIntent(); promoMsg('Checking ' + code + '…'); requestQuote();
        });
        on($('[data-tb-promo-remove]', promoBox), 'click', function () { delete intent.discount_code; saveIntent(); pf.elements.code.value = ''; promoMsg(''); requestQuote(); });
      }
      if (rwBox) on(rwBox, 'change', function (e) {
        if (!e.target.matches('[data-tb-rw-use]')) return;
        if (e.target.checked) intent.loyalty_redeem = rewardsMe && rewardsMe.stamps && rewardsMe.stamps.rewards_ready ? { stamp_reward: true } : { max: true };
        else delete intent.loyalty_redeem;
        saveIntent(); requestQuote();
      });
      // Allergy declaration (sent as `allergy` with the order; the kitchen sees it on the ticket).
      var filterKeys = store.get('tb_allergen_filter', { exclude: [] }).exclude || [];
      if (allergyBox && filterKeys.length) {
        filterKeys.forEach(function (k) { var cb = $('input[value="' + k + '"]', allergyBox); if (cb) cb.checked = true; });
        var det = allergyBox.closest('details'); if (det) det.open = true;
      }
      TB.addOrderExtra(function () {
        var x = {};
        if (hasIntent()) x.pricing = intent;
        if (allergyBox) {
          var keys = $$('input[name="tb-allergy"]:checked', allergyBox).map(function (i) { return i.value; });
          var note = ($('[data-tb-allergy-note]', allergyBox) || {}).value || '';
          if (keys.length || note.trim()) x.allergy = { allergens: keys, note: note.trim() || undefined };
        }
        return x;
      });
      TB.onCheckout(function () { requestQuote(); if (rwBox) paintRewardsBox(); });
      TB.onAuth(function () { rewardsPromise = null; requestQuote(); });
      // A successful order clears the one-off intent.
      window.addEventListener('pagehide', function () { if (!TB.Cart.count()) { try { sessionStorage.removeItem('tb_pricing_intent'); } catch (x) {} } });
    }

    /* ── Meal deals (bundles) ──────────────────────────────────────── */
    var bundleDlg = $('[data-tb-bundle-modal]');
    function openBundle(bundle) {
      if (!bundleDlg) return;
      var body = $('[data-tb-bundle-body]', bundleDlg), err = $('[data-tb-bundle-error]', bundleDlg), btn = $('[data-tb-bundle-add]', bundleDlg);
      $('[data-tb-bundle-title]', bundleDlg).textContent = bundle.name;
      $('[data-tb-bundle-desc]', bundleDlg).textContent = bundle.description || '';
      body.innerHTML = (bundle.groups || []).map(function (g, gi) {
        var multi = (g.max_choices || 1) > 1, step = gi + 1;
        return '<fieldset class="tb-group" data-tb-bgroup data-id="' + esc(g.id) + '" data-min="' + (g.min_choices || 1) + '" data-max="' + (g.max_choices || 1) + '">' +
          '<legend class="tb-group__title"><span><span class="tb-bstep">' + step + '</span> ' + esc(g.name) + '</span><span class="tb-group__rule">' + (multi ? 'Choose up to ' + g.max_choices : 'Choose 1') + '</span></legend>' +
          (g.options || []).map(function (o) {
            var up = Number(o.upcharge) || 0;
            return '<label class="tb-opt"><input type="' + (multi ? 'checkbox' : 'radio') + '" name="b-' + esc(g.id) + '" value="' + esc(o.product_id) + '" data-up="' + up + '" data-name="' + esc(o.name) + '">' +
              (o.image_url ? '<img class="tb-opt__img" src="' + esc(o.image_url) + '" alt="" width="44" height="44" loading="lazy">' : '') +
              '<span class="tb-opt__label">' + esc(o.name) + '</span>' + (up ? '<span class="tb-opt__price">+' + money(up) + '</span>' : '') + '</label>';
          }).join('') + '</fieldset>';
      }).join('');
      err.hidden = true;
      function total() { var t = Number(bundle.price) || 0; $$('input:checked', body).forEach(function (i) { t += Number(i.getAttribute('data-up')) || 0; }); return t; }
      function refresh() {
        $$('[data-tb-bgroup]', body).forEach(function (g) {
          var max = +g.getAttribute('data-max'), boxes = $$('input[type=checkbox]', g), n = boxes.filter(function (b) { return b.checked; }).length;
          boxes.forEach(function (b) { b.disabled = !b.checked && n >= max; });
        });
        btn.textContent = 'Add meal deal · ' + money(total());
      }
      body.onchange = function () { err.hidden = true; refresh(); };
      btn.onclick = function () {
        var choices = [], names = [], bad = null;
        $$('[data-tb-bgroup]', body).forEach(function (g) {
          var picked = $$('input:checked', g), min = +g.getAttribute('data-min');
          if (picked.length < min && !bad) bad = g;
          picked.forEach(function (i) { choices.push({ group_id: g.getAttribute('data-id'), product_id: i.value, modifier_ids: [] }); names.push(i.getAttribute('data-name')); });
        });
        if (bad) { err.textContent = 'Please choose: ' + $('legend span', bad).textContent.replace(/^\d+\s*/, ''); err.hidden = false; $('input', bad).focus(); return; }
        TB.Cart.add({ id: 'bundle:' + bundle.id, name: bundle.name, image: bundle.image_url || '', url: '', unit: total(), qty: 1, mods: [{ id: '', label: names.join(' + ') }], notes: '', bundle: { bundle_id: bundle.id, choices: choices } });
        TB.closeDialog(bundleDlg); toast(bundle.name + ' added'); TB.bump();
      };
      refresh();
      TB.openDialog(bundleDlg);
    }
    d.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-tb-bundle-open]');
      if (!b) return;
      var card = b.closest('[data-tb-bundle-card]');
      var bundle = null; try { bundle = JSON.parse(card.getAttribute('data-tb-bundle')); } catch (x) {}
      if (bundle) openBundle(bundle);
    });

    /* ── Allergen filter on the menu ───────────────────────────────── */
    function applyAllergenFilter(scope) {
      var st = store.get('tb_allergen_filter', { exclude: [], diet: [], strict: false });
      $$('[data-tb-allergen-filter]', scope).forEach(function (box) {
        $$('input[data-exclude-allergen]', box).forEach(function (i) { i.checked = st.exclude.indexOf(i.value) >= 0; });
        $$('input[data-require-dietary]', box).forEach(function (i) { i.checked = (st.diet || []).indexOf(i.value) >= 0; });
        var strict = $('input[data-allergen-strict]', box); if (strict) strict.checked = !!st.strict;
        var n = st.exclude.length + (st.diet || []).length, cnt = $('[data-tb-af-count]', box);
        if (cnt) { cnt.textContent = n ? n : ''; cnt.hidden = !n; }
        box.classList.toggle('is-active', n > 0);
      });
      var hidden = 0, flagged = 0;
      $$('[data-tb-menu-item]').forEach(function (li) {
        var card = li.querySelector('[data-allergens]') || li, has = (card.getAttribute('data-allergens') || '').split(' '), diet = (card.getAttribute('data-dietary') || '').split(' ');
        var status = card.getAttribute('data-allergen-status') || 'complete', unknown = status !== 'complete' && st.exclude.length > 0;
        var hide = st.exclude.some(function (k) { return has.indexOf(k) >= 0; }) || (st.diet || []).some(function (k) { return diet.indexOf(k) < 0; }) || (unknown && st.strict);
        li.classList.toggle('tb-x-allergen', hide);
        li.classList.toggle('tb-ask-staff', !hide && unknown);
        if (hide) hidden++; else if (unknown) flagged++;
      });
      $$('[data-tb-menu-cat]').forEach(function (cat) {
        var any = $$('[data-tb-menu-item]', cat).some(function (li) { return !li.hidden && !li.classList.contains('tb-x-allergen'); });
        cat.classList.toggle('tb-x-allergen', !any);
      });
      $$('[data-tb-af-summary]').forEach(function (el) {
        el.textContent = (st.exclude.length || (st.diet || []).length) ? (hidden ? hidden + ' dish' + (hidden === 1 ? '' : 'es') + ' hidden' : 'No dishes hidden') + (flagged ? ' · ' + flagged + ' without full allergen information: ask staff' : '') : '';
      });
    }
    d.addEventListener('change', function (e) {
      var box = e.target.closest && e.target.closest('[data-tb-allergen-filter]');
      if (!box) return;
      store.set('tb_allergen_filter', {
        exclude: $$('input[data-exclude-allergen]:checked', box).map(function (i) { return i.value; }),
        diet: $$('input[data-require-dietary]:checked', box).map(function (i) { return i.value; }),
        strict: !!($('input[data-allergen-strict]', box) || {}).checked
      });
      applyAllergenFilter(d);
    });
    d.addEventListener('click', function (e) {
      if (!(e.target.closest && e.target.closest('[data-tb-af-clear]'))) return;
      store.set('tb_allergen_filter', { exclude: [], diet: [], strict: false }); applyAllergenFilter(d);
    });
    d.addEventListener('input', function (e) { if (e.target.matches && e.target.matches('[data-tb-menu-search]')) setTimeout(function () { applyAllergenFilter(d); }, 0); });
    if ($('[data-tb-allergen-filter]')) applyAllergenFilter(d);

    /* ── Gift card balance ─────────────────────────────────────────── */
    $$('[data-tb-gc-balance]').forEach(function (f) {
      on(f, 'submit', function (e) {
        e.preventDefault();
        var out = $('[data-tb-gc-result]', f.parentNode), code = f.elements.code.value.trim();
        if (code.replace(/[\s-]/g, '').length < 8) { out.innerHTML = '<p class="tb-error">Type the full code from your gift card.</p>'; return; }
        f.querySelector('button').disabled = true; out.innerHTML = '<p class="tb-fine">Checking…</p>';
        api('POST', '/api/storefront/gift-cards/balance', { code: code }).then(function (r) {
          f.querySelector('button').disabled = false;
          if (r.status === 429) { out.innerHTML = '<p class="tb-error">' + esc(TB.errText(r, 'Too many tries. Please wait a few minutes.')) + '</p>'; return; }
          if (!r.ok) { out.innerHTML = '<p class="tb-error">' + esc(r.status === 404 && (!r.body || r.body.error_code === 'invalid_code') ? 'We could not find that code. Check it and try again.' : TB.errText(r, 'Gift cards are not available right now.')) + '</p>'; return; }
          var g = r.body, live = g.status === 'active';
          out.innerHTML = '<div class="tb-gc__card' + (live ? '' : ' is-off') + '" role="status"><span class="tb-fine">Card ending ' + esc(g.last4) + '</span><strong class="tb-gc__bal">' + esc(g.display) + '</strong>' +
            '<span class="tb-fine">' + (live ? (g.expires_at ? 'Use by ' + fmtDay(g.expires_at) : 'No expiry') : 'This card is ' + esc(g.status)) + (g.item_reward ? ' · ' + esc(g.item_reward.name) : '') + '</span></div>';
        }).catch(function () { f.querySelector('button').disabled = false; out.innerHTML = '<p class="tb-error">Network problem. Please try again.</p>'; });
      });
    });

    /* ── Table booking quick flow ──────────────────────────────────── */
    $$('[data-tb-book]').forEach(function (sec) {
      var form = $('form', sec), base = sec.getAttribute('data-api') || '/api/storefront/bookings', timesEl = $('[data-tb-book-times]', sec), go = $('[data-tb-book-go]', sec);
      var st = { party: +(form.elements.party.value || 2), date: form.elements.date.value, time: '' };
      function branchId() { return form.elements.branch ? form.elements.branch.value : ''; }
      function href() { return (form.getAttribute('action') || '/book') + '?' + ['branch=' + encodeURIComponent(branchId()), 'party=' + st.party, 'date=' + st.date, st.time ? 'time=' + st.time : ''].filter(Boolean).join('&'); }
      function paintGo() { go.href = href(); go.textContent = st.time ? 'Book ' + st.time + ' for ' + st.party + ' →' : 'Choose a time'; go.setAttribute('aria-disabled', st.time ? 'false' : 'true'); }
      function load() {
        st.time = ''; paintGo();
        timesEl.innerHTML = '<p class="tb-fine" aria-busy="true">Finding tables…</p>';
        fetch(base + '/availability?branch_id=' + encodeURIComponent(branchId()) + '&date=' + st.date + '&party_size=' + st.party, { credentials: 'same-origin' })
          .then(function (r) { return r.json().then(function (b) { return { ok: r.ok, body: b }; }); })
          .then(function (res) {
            if (!res.ok) { timesEl.innerHTML = '<p class="tb-fine">' + esc((res.body && res.body.error) || 'Times could not be loaded.') + ' <a href="' + esc(href()) + '">Open the booking page</a></p>'; return; }
            var slots = (res.body.slots || []).filter(function (s) { return s.available; });
            if (!res.body.bookable || !slots.length) { timesEl.innerHTML = '<p class="tb-fine">' + esc(res.body.reason ? 'No tables that day.' : 'Fully booked that day.') + ' Try another date' + (DATA.phone ? ' or call us' : '') + '.</p>'; return; }
            timesEl.innerHTML = '<div class="tb-book__slots" role="radiogroup" aria-label="Time">' + slots.slice(0, 16).map(function (s) {
              return '<button type="button" role="radio" aria-checked="false" class="tb-book__slot" data-time="' + esc(s.time) + '">' + esc(s.time) + '</button>';
            }).join('') + '</div>';
          }).catch(function () { timesEl.innerHTML = '<p class="tb-fine"><a href="' + esc(href()) + '">Open the booking page</a> to see times.</p>'; });
      }
      on(sec, 'click', function (e) {
        var p = e.target.closest('[data-party]'), dt = e.target.closest('[data-date]'), t = e.target.closest('[data-time]');
        if (p) { st.party = +p.getAttribute('data-party'); form.elements.party.value = st.party; $$('[data-party]', sec).forEach(function (b) { b.setAttribute('aria-checked', String(b === p)); }); load(); }
        if (dt) { st.date = dt.getAttribute('data-date'); form.elements.date.value = st.date; $$('[data-date]', sec).forEach(function (b) { b.setAttribute('aria-checked', String(b === dt)); }); load(); }
        if (t) { st.time = t.getAttribute('data-time'); $$('[data-time]', sec).forEach(function (b) { b.setAttribute('aria-checked', String(b === t)); }); paintGo(); go.focus(); }
        if (e.target.closest('[data-tb-book-go]') && !st.time) { e.preventDefault(); toast('Choose a time first'); }
      });
      on(form, 'change', function (e) {
        if (e.target.name === 'date') { st.date = e.target.value; $$('[data-date]', sec).forEach(function (b) { b.setAttribute('aria-checked', String(b.getAttribute('data-date') === st.date)); }); load(); }
        if (e.target.name === 'party') { st.party = +e.target.value; load(); }
        if (e.target.name === 'branch') load();
      });
      // Date chips: today + 6 days in the restaurant's calendar (utils.today).
      var datesEl = $('[data-tb-book-dates]', sec);
      if (datesEl) {
        var today0 = /^\d{4}-\d{2}-\d{2}$/.test(DATA.today || '') ? DATA.today : new Date().toISOString().slice(0, 10);
        var t0 = Date.UTC(+today0.slice(0, 4), +today0.slice(5, 7) - 1, +today0.slice(8, 10)), html = '';
        for (var i = 0; i < 7; i++) {
          var dt = new Date(t0 + i * 864e5), iso = dt.toISOString().slice(0, 10);
          var wd = i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : dt.toLocaleDateString(DATA.locale || undefined, { weekday: 'short', timeZone: 'UTC' });
          html += '<button type="button" role="radio" class="tb-book__chip tb-book__date" aria-checked="' + (iso === st.date) + '" data-date="' + iso + '"><span>' + esc(wd) + '</span><strong>' + esc(dt.toLocaleDateString(DATA.locale || undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' })) + '</strong></button>';
        }
        datesEl.innerHTML = html;
        if (!st.date) st.date = today0;
      }
      sec.classList.add('is-enhanced');
      load();
    });

    /* ── My bookings on the account page ───────────────────────────── */
    var mb = $('[data-tb-mybookings]');
    function loadBookings() {
      if (!mb || !Auth.token()) return;
      api('GET', '/api/storefront/bookings/mine').then(function (r) {
        var list = r.ok ? (Array.isArray(r.body) ? r.body : (r.body && (r.body.bookings || r.body.data)) || []) : null;
        if (!list) { mb.hidden = true; return; }
        mb.hidden = false;
        $('[data-tb-mybookings-list]', mb).innerHTML = list.length ? list.slice(0, 5).map(function (b) {
          var when = new Date(b.starts_at);
          return '<div class="tb-orderrow"><span><strong>' + esc(when.toLocaleDateString(DATA.locale || undefined, { weekday: 'short', day: 'numeric', month: 'short' })) + ' · ' + esc(when.toLocaleTimeString(DATA.locale || undefined, { hour: 'numeric', minute: '2-digit' })) + '</strong><br><span class="tb-orderrow__meta">' + esc(b.party_size) + ' guests · ' + esc(b.reference) + '</span></span>' +
            '<span><span class="tb-pill' + (b.status === 'cancelled' ? ' tb-pill--bad' : ' tb-pill--live') + '">' + esc(String(b.status).replace(/_/g, ' ')) + '</span>' + (b.manage_url ? '<br><a href="' + esc(b.manage_url) + '">Manage</a>' : '') + '</span></div>';
        }).join('') : '<p class="tb-fine">No bookings yet.</p>';
      });
    }
    loadBookings(); TB.onAuth(loadBookings);

    /* ── Account: add an address with a map pin ─────────────────────── */
    var accForm = $('[data-tb-acc-addr-form]'), accPin = null;
    if (accForm) {
      on($('[data-tb-acc-geo]', accForm), 'click', function () {
        var st = $('[data-tb-acc-geo-status]', accForm);
        TB.locate({ status: st, start: accPin, onConfirm: function (res) {
          accPin = res;
          var a = res.address || {};
          if (a.address_line1) accForm.elements.address_line1.value = a.address_line1;
          if (a.address_line2 && !accForm.elements.address_line2.value) accForm.elements.address_line2.value = a.address_line2;
          if (a.city) accForm.elements.city.value = a.city;
          st.textContent = 'Pin set ✓' + (res.check && res.check.deliverable ? ' · we deliver here (' + res.check.area.name + ')' : res.check ? ' · outside our delivery area' : '');
          accForm.elements.address_line1.focus();
        } });
      });
      on(accForm, 'submit', function (e) {
        e.preventDefault();
        var f = accForm, err = $('[data-tb-acc-addr-error]', f), line1 = f.elements.address_line1.value.trim();
        err.hidden = true;
        if (!line1) { err.textContent = 'Please add the house and street.'; err.hidden = false; f.elements.address_line1.focus(); return; }
        api('POST', '/api/storefront/customer/addresses', {
          label: f.elements.label.value.trim() || 'Home', address_line1: line1, address_line2: f.elements.address_line2.value.trim(),
          city: f.elements.city.value.trim(), delivery_notes: f.elements.delivery_notes.value.trim(),
          lat: accPin ? accPin.lat : null, lng: accPin ? accPin.lng : null
        }).then(function (r) {
          if (!r.ok) { err.textContent = TB.errText(r, 'Could not save the address.'); err.hidden = false; return; }
          f.reset(); accPin = null; $('[data-tb-acc-newaddr]').open = false; toast('Address saved');
          d.dispatchEvent(new CustomEvent('tb:addresses-changed'));
        });
      });
    }

    /* ── QR table mode ─────────────────────────────────────────────── */
    function tableMode() {
      var m = /(?:^|;\s*)tq_table_mode=([^;]+)/.exec(d.cookie || ''), t = null;
      if (m) { try { t = JSON.parse(decodeURIComponent(m[1])); } catch (x) { t = null; } }
      d.documentElement.classList.toggle('tb-table-mode', !!t);
      $$('[data-tb-table-bar]').forEach(function (bar) {
        if (!t) { bar.hidden = true; return; }
        $('[data-tb-table-label]', bar).textContent = 'Table ' + (t.label || t.table) + ' · Dine-in' + (t.branch ? ' · ' + t.branch : '');
        bar.hidden = false;
        fetch('/api/storefront/table/bill', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (b) {
          var el = $('[data-tb-table-bill]', bar);
          if (!b || !el || b.closed || !b.remaining_minor) return;
          el.textContent = money(b.remaining_minor) + ' to pay'; el.hidden = false;
        }).catch(function () {});
      });
      return t;
    }
    var table = tableMode();
    if (table) on($('[data-tb-table-leave]'), 'click', function () {
      fetch('/api/storefront/table/leave', { method: 'POST', credentials: 'same-origin' }).finally(function () { d.cookie = 'tq_table_mode=; Max-Age=0; Path=/'; tableMode(); toast('You left table mode'); });
    });

    document.addEventListener('tastiqo:section:load', function (e) { applyAllergenFilter(e.detail && e.detail.target || d); renderChip(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
