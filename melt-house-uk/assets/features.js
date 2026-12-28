(function () {
  "use strict";
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function site() {
    var el = document.getElementById("site-data");
    try { return el ? JSON.parse(el.textContent || "{}") : {}; } catch (e) { return {}; }
  }
  function sessionKey() {
    var data = site();
    return "rs:" + ((data.restaurant && data.restaurant.id) || location.host) + ":session";
  }
  var keepFor = 30 * 24 * 60 * 60 * 1000;
  function session() {
    try {
      var raw = localStorage.getItem(sessionKey()) || sessionStorage.getItem(sessionKey());
      if (!raw) return null;
      var ses = JSON.parse(raw);
      if (ses && ses.obtained_at && Date.now() - ses.obtained_at > keepFor) {
        localStorage.removeItem(sessionKey());
        sessionStorage.removeItem(sessionKey());
        return null;
      }
      localStorage.setItem(sessionKey(), raw);
      sessionStorage.removeItem(sessionKey());
      return ses;
    } catch (e) { return null; }
  }
  function token() {
    var ses = session();
    return ses && ses.access_token ? ses.access_token : "";
  }
  function authHeaders() {
    var t = token();
    return t ? { Authorization: "Bearer " + t, "Content-Type": "application/json" } : { "Content-Type": "application/json" };
  }

  function signInHref() {
    try { sessionStorage.setItem("mh:return", location.pathname + location.search); } catch (e) {}
    return "/account/login";
  }

  function afterSignIn() {
    if (!token()) return;
    var back = "";
    try { back = sessionStorage.getItem("mh:return") || ""; } catch (e) {}
    if (!back || back.charAt(0) !== "/" || back.indexOf("//") === 0) return;
    if (location.pathname + location.search === back) { try { sessionStorage.removeItem("mh:return"); } catch (e) {} return; }
    if (location.pathname === "/account" || location.pathname.indexOf("/account/login") === 0) {
      try { sessionStorage.removeItem("mh:return"); } catch (e) {}
      location.replace(back);
    }
  }

  function showSignedIn() {
    var signed = !!token();
    $$("[data-mh-when-signed]").forEach(function (el) { el.hidden = !signed; });
    $$("[data-mh-when-out]").forEach(function (el) { el.hidden = signed; });
    var ses = session();
    var name = ses && ses.customer && (ses.customer.full_name || ses.customer.name);
    $$("[data-account-label]").forEach(function (el) { el.textContent = signed ? String(name || "").trim().split(/\s+/)[0] || "Account" : "Sign in"; });
    $$("[data-account-link]").forEach(function (el) {
      el.classList.toggle("is-in", signed);
      el.setAttribute("aria-expanded", "false");
    });
  }

  function book() {
    $$("[data-mh-book]").forEach(function (sec) {
      var form = $("form", sec);
      if (!form) return;
      if (!token()) {
        form.innerHTML = "<p>Sign in to book a table.</p><a class=\"btn btn--primary\" href=\"" + signInHref() + "\">Sign in</a>";
        return;
      }
      var base = sec.getAttribute("data-api") || "/api/storefront/bookings";
      var timesEl = $("[data-mh-book-times]", sec);
      var go = $("[data-mh-book-go]", sec);
      var datesEl = $("[data-mh-book-dates]", sec);
      var st = { party: +(form.elements.party.value || 2), date: form.elements.date.value, time: "" };
      function branchId() { return form.elements.branch ? form.elements.branch.value : ""; }
      function href() {
        return (form.getAttribute("action") || "/book") + "?" + ["branch=" + encodeURIComponent(branchId()), "party=" + st.party, "date=" + encodeURIComponent(st.date), st.time ? "time=" + encodeURIComponent(st.time) : ""].filter(Boolean).join("&");
      }
      function paintGo() {
        go.href = href();
        go.textContent = st.time ? "Book " + st.time + " for " + st.party : "Choose a time";
        go.setAttribute("aria-disabled", st.time ? "false" : "true");
      }
      function load() {
        st.time = "";
        paintGo();
        timesEl.innerHTML = "<p class=\"muted\">Finding tables…</p>";
        fetch(base + "/availability?branch_id=" + encodeURIComponent(branchId()) + "&date=" + encodeURIComponent(st.date) + "&party_size=" + st.party, { credentials: "same-origin" })
          .then(function (r) { return r.json().then(function (b) { return { ok: r.ok, body: b }; }); })
          .then(function (res) {
            var slots = res.ok ? (res.body.slots || []).filter(function (s) { return s.available; }) : [];
            if (!res.ok || !slots.length) {
              timesEl.innerHTML = "<p class=\"muted\">No tables at that time. <a href=\"" + esc(href()) + "\">Open the booking page</a></p>";
              return;
            }
            timesEl.innerHTML = "<div class=\"book-slots\" role=\"radiogroup\" aria-label=\"Time\">" + slots.slice(0, 16).map(function (s) {
              return "<button type=\"button\" class=\"book-chip\" role=\"radio\" aria-checked=\"false\" data-time=\"" + esc(s.time) + "\">" + esc(s.time) + "</button>";
            }).join("") + "</div>";
          })
          .catch(function () {
            timesEl.innerHTML = "<p class=\"muted\"><a href=\"" + esc(href()) + "\">Open the booking page</a></p>";
          });
      }
      if (datesEl) {
        var today = sec.getAttribute("data-today") || "";
        if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) today = new Date().toISOString().slice(0, 10);
        var t0 = Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10));
        var html = "";
        for (var i = 0; i < 7; i++) {
          var dt = new Date(t0 + i * 864e5);
          var iso = dt.toISOString().slice(0, 10);
          var label = i === 0 ? "Today" : i === 1 ? "Tomorrow" : dt.toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" });
          html += "<button type=\"button\" class=\"book-chip\" role=\"radio\" aria-checked=\"" + (iso === st.date) + "\" data-date=\"" + iso + "\"><span>" + esc(label) + "</span> " + esc(dt.toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" })) + "</button>";
        }
        datesEl.innerHTML = html;
        if (!st.date) st.date = today;
      }
      sec.addEventListener("click", function (e) {
        var p = e.target.closest && e.target.closest("[data-party]");
        var dt = e.target.closest && e.target.closest("[data-date]");
        var t = e.target.closest && e.target.closest("[data-time]");
        if (p) {
          st.party = +p.getAttribute("data-party");
          form.elements.party.value = st.party;
          $$("[data-party]", sec).forEach(function (b) { b.setAttribute("aria-checked", String(b === p)); });
          load();
        }
        if (dt) {
          st.date = dt.getAttribute("data-date");
          form.elements.date.value = st.date;
          $$("[data-date]", sec).forEach(function (b) { b.setAttribute("aria-checked", String(b === dt)); });
          load();
        }
        if (t) {
          st.time = t.getAttribute("data-time");
          $$("[data-time]", sec).forEach(function (b) { b.setAttribute("aria-checked", String(b === t)); });
          paintGo();
        }
        if (e.target.closest && e.target.closest("[data-mh-book-go]") && !st.time) e.preventDefault();
      });
      form.addEventListener("change", function (e) {
        if (e.target.name === "date") { st.date = e.target.value; load(); }
        if (e.target.name === "party") { st.party = +e.target.value; load(); }
        if (e.target.name === "branch") load();
      });
      var submit = $("button[type=submit]", form);
      if (submit) submit.hidden = true;
      load();
    });
  }

  function storeKey(name) {
    var data = site();
    return "rs:" + ((data.restaurant && data.restaurant.id) || location.host) + ":" + name;
  }
  function readStore(name) {
    try { return JSON.parse(localStorage.getItem(storeKey(name)) || "null"); } catch (e) { return null; }
  }
  function usePoints() {
    try { return sessionStorage.getItem("mh:use-points") === "1"; } catch (e) { return false; }
  }
  function money(n) {
    var cur = (site().localization && site().localization.currency) || "PKR";
    var value = Number(n);
    if (!isFinite(value)) return "";
    try { return new Intl.NumberFormat(undefined, { style: "currency", currency: cur }).format(value); }
    catch (err) { return cur + " " + value.toFixed(2); }
  }
  function installOrderPricing() {
    if (window.__mhPricing) return;
    window.__mhPricing = true;
    var orig = window.fetch;
    window.fetch = function (url, opts) {
      var path = typeof url === "string" ? url : (url && url.url) || "";
      if (usePoints() && opts && String(opts.method || "GET").toUpperCase() === "POST" && path.indexOf("/api/storefront/orders") >= 0 && typeof opts.body === "string") {
        try {
          var body = JSON.parse(opts.body);
          body.pricing = Object.assign({}, body.pricing || {}, { loyalty_redeem: { max: true } });
          opts = Object.assign({}, opts, { body: JSON.stringify(body) });
        } catch (e) {}
      }
      return orig.call(this, url, opts);
    };
  }

  function rewards() {
    var root = $("[data-mh-rewards]"), view = window.LoyaltyView;
    if (!root || root.getAttribute("data-enabled") !== "1") return;
    if (!view) { document.addEventListener("DOMContentLoaded", rewards, { once: true }); return; }
    var body = $("[data-mh-rewards-body]", root);
    var picks = view.store((site().restaurant && site().restaurant.id) || "");
    var o = { money: money, signedIn: !!token(), checkoutUrl: (site().routes || {}).checkout || "/checkout" };

    function get(path, again) {
      return fetch("/api/storefront/rewards/" + path, { headers: authHeaders(), credentials: "same-origin" }).then(function (r) {
        if (r.status === 401 && !again) return refreshSession().then(function (t) { return t ? get(path, true) : { out: true }; });
        return r.json().then(function (b) { return { ok: r.ok, out: r.status === 401, body: b }; });
      });
    }
    function draw() {
      o.reserved = picks.read();
      var dishes = o.items || [], keep = document.activeElement && document.activeElement.getAttribute("data-id"), act = keep && document.activeElement.getAttribute("data-lv");
      body.innerHTML = view.html(o);
      view.paint(body);
      if (keep) {
        var el = $("[data-id='" + keep + "'][data-lv='" + act + "']", body) || $("[data-id='" + keep + "']", body);
        if (el) el.focus();
      }
      return dishes;
    }
    function failed() {
      body.innerHTML = "<p class=\"notice notice--error\">We couldn't load your rewards. <button type=\"button\" class=\"link-btn\" data-lv=\"retry\">Try again</button></p>";
    }
    function load() {
      var none = function () { return { ok: false }; };
      Promise.all([get("program"), o.signedIn ? get("me") : null, get("catalog").catch(none), o.signedIn ? get("me/history?limit=10").catch(none) : null]).then(function (r) {
        if (!r[0].ok || (r[1] && !r[1].ok && !r[1].out)) { failed(); return; }
        if (r[1] && r[1].out) o.signedIn = false;
        o.program = r[0].body;
        o.me = o.signedIn ? r[1].body : null;
        o.items = (r[2].ok && r[2].body.reward_shop && r[2].body.items) || [];
        o.itemsFailed = !r[2].ok;
        o.history = r[3] && r[3].ok ? r[3].body.entries || [] : null;
        o.more = r[3] && r[3].ok ? r[3].body.next_before : null;
        draw();
      }).catch(failed);
    }

    // The dish goes in the basket like any other; the checkout then takes its
    // points instead of its price.
    function lines(change) {
      var key = "rs:" + site().restaurant.id + ":cart", cart = readStore("cart");
      if (!cart || !Array.isArray(cart.lines)) cart = { v: 1, lines: [], branch_id: (site().branch && site().branch.id) || null };
      change(cart.lines);
      cart.lines = cart.lines.filter(function (l) { return l.quantity > 0; });
      try { localStorage.setItem(key, JSON.stringify(cart)); } catch (e) { return false; }
      window.dispatchEvent(new StorageEvent("storage", { key: key }));
      return true;
    }
    function add(it) {
      var n = (picks.read()[it.id] || 0) + 1;
      if (it.needs_options) { picks.set(it.id, n); location.href = "/item/" + encodeURIComponent(it.slug); return; }
      var saved = lines(function (list) {
        var plain = list.filter(function (l) { return l.product_id === it.id && !(l.modifier_ids || []).length && !l.notes; })[0];
        if (plain) plain.quantity += 1;
        else list.push({ key: it.id + "||", product_id: it.id, name: it.name, quantity: 1, modifier_ids: [], notes: "", seen_unit: Number(it.price) || null });
      });
      if (saved) picks.set(it.id, n);
      o.note = saved ? "" : "We couldn't add it. Please allow this site to store data and try again.";
      o.bad = !saved;
    }
    function less(it) {
      var n = (picks.read()[it.id] || 0) - 1;
      picks.set(it.id, n);
      lines(function (list) {
        var one = list.filter(function (l) { return l.product_id === it.id; }).pop();
        if (one) one.quantity -= 1;
      });
    }

    body.addEventListener("click", function (e) {
      var btn = e.target.closest && e.target.closest("[data-lv]");
      if (!btn || btn.disabled) return;
      var act = btn.getAttribute("data-lv"), it = (o.items || []).filter(function (x) { return x.id === btn.getAttribute("data-id"); })[0];
      if (act === "retry") load();
      if (act === "all") { o.showAll = true; draw(); }
      if (act === "add" && it) { add(it); draw(); }
      if (act === "less" && it) { less(it); draw(); }
      if (act === "signin") {
        var dlg = $("[data-sign-in-dialog]"), opener = $("[data-open-sign-in]", root);
        if (dlg && opener) opener.click(); else location.href = signInHref();
      }
      if (act === "join") {
        btn.disabled = true;
        fetch("/api/storefront/rewards/join", { method: "POST", headers: authHeaders(), credentials: "same-origin", body: "{}" }).then(function (r) {
          o.note = r.ok ? "You're in. Welcome to " + (o.program.name || "rewards") + "." : "We couldn't sign you up. Please try again.";
          o.bad = !r.ok;
          load();
        }).catch(function () { btn.disabled = false; o.note = "No connection. Please try again."; o.bad = true; draw(); });
      }
      if (act === "more" && o.more) {
        btn.disabled = true;
        get("me/history?limit=20&before=" + encodeURIComponent(o.more)).then(function (r) {
          if (!r.ok) { btn.disabled = false; return; }
          o.history = o.history.concat(r.body.entries || []);
          o.more = r.body.next_before;
          draw();
        }).catch(function () { btn.disabled = false; });
      }
    });
    load();
  }

  // The basket says which dishes will be paid for with points.
  function pointsInCart() {
    var id = site().restaurant && site().restaurant.id;
    var key = "rs:" + id + ":reward_dishes", busy = false;
    function paint() {
      if (busy) return;
      var picks = {}, cart = readStore("cart"), names = [];
      try { picks = JSON.parse(localStorage.getItem(key) || "{}") || {}; } catch (e) {}
      ((cart && cart.lines) || []).forEach(function (l) {
        var n = Math.min(Number(picks[l.product_id]) || 0, l.quantity);
        if (n > 0) { names.push(n + " × " + (l.name || "dish")); picks[l.product_id] -= n; }
      });
      busy = true;
      $$("[data-cart-summary]").forEach(function (box) {
        var note = $("[data-mh-with-points]", box);
        if (!names.length || !box.children.length) { if (note) note.remove(); return; }
        if (!note) { note = document.createElement("p"); note.className = "notice"; note.setAttribute("data-mh-with-points", ""); box.insertBefore(note, box.firstChild); }
        var text = "Paid with points at checkout: " + names.join(", ") + ".";
        if (note.textContent !== text) note.textContent = text;
      });
      busy = false;
    }
    if (!id) return;
    $$("[data-cart-summary]").forEach(function (box) { new MutationObserver(paint).observe(box, { childList: true }); });
    paint();
  }

  function checkoutPoints() {
    var page = $("[data-checkout]");
    if (!page || !token()) return;
    installOrderPricing();
    var me = null;
    var quoted = null;
    function paintTotal() {
      if (!usePoints() || !quoted) return;
      var due = typeof quoted.amount_due === "number" ? quoted.amount_due : quoted.total;
      var btn = $("[data-place-order]", page);
      var spans = btn ? btn.querySelectorAll("span") : [];
      if (spans.length > 1 && isFinite(due)) spans[spans.length - 1].textContent = money(due);
      var note = $("[data-mh-points-note]", page);
      if (!note) return;
      var used = (quoted.adjustments || []).filter(function (a) { return a.stage === "loyalty"; })[0];
      var rej = (quoted.rejected || []).filter(function (a) { return a.what === "loyalty"; })[0];
      note.textContent = used ? "Points take " + money(Math.abs(used.amount)) + " off this order." : (rej && rej.message) || "";
    }
    function quote() {
      var cart = readStore("cart");
      var sel = readStore("selection") || {};
      var branch = (cart && cart.branch_id) || sel.branch_id || (site().branch && site().branch.id);
      if (!cart || !cart.lines || !cart.lines.length || !branch) return;
      var body = {
        branch_id: branch,
        order_type: sel.order_type || "pickup",
        items: cart.lines.map(function (line) {
          return { product_id: line.product_id, quantity: line.quantity, modifier_ids: line.modifier_ids || [] };
        })
      };
      if (sel.order_type === "delivery" && sel.delivery_area_id) body.delivery_area_id = sel.delivery_area_id;
      if (usePoints()) body.pricing = { loyalty_redeem: { max: true } };
      fetch("/api/storefront/checkout/quote", { method: "POST", headers: authHeaders(), credentials: "same-origin", body: JSON.stringify(body) })
        .then(function (r) { return r.json().then(function (b) { return { ok: r.ok, body: b }; }); })
        .then(function (res) { if (res.ok) { quoted = res.body; paintTotal(); } })
        .catch(function () {});
    }
    function mount() {
      var review = $("[data-step-body='review']", page);
      if (!review || $("[data-mh-points]", review) || !me) return;
      var box = document.createElement("div");
      box.className = "card points-box";
      box.setAttribute("data-mh-points", "");
      if (!me.member) {
        box.innerHTML = "<p>Join rewards to earn points on this order and spend them next time.</p><button type=\"button\" class=\"btn btn--primary btn--sm\" data-mh-join>Join rewards</button>";
      } else if (!(me.balance && me.balance.available > 0)) {
        box.innerHTML = "<p>You have " + esc(me.balance && (me.balance.display || "0")) + ". This order still earns points.</p>";
      } else {
        box.innerHTML = "<label class=\"check\"><input type=\"checkbox\" data-mh-use-points" + (usePoints() ? " checked" : "") + "> Use my points (" + esc(me.balance.display || me.balance.available) + ")</label><p class=\"muted\" data-mh-points-note></p>";
      }
      review.insertBefore(box, review.firstChild);
      paintTotal();
    }
    page.addEventListener("change", function (e) {
      if (!e.target.matches || !e.target.matches("[data-mh-use-points]")) return;
      try { sessionStorage.setItem("mh:use-points", e.target.checked ? "1" : "0"); } catch (err) {}
      quote();
    });
    page.addEventListener("click", function (e) {
      var join = e.target.closest && e.target.closest("[data-mh-join]");
      if (!join) return;
      join.disabled = true;
      fetch("/api/storefront/rewards/join", { method: "POST", headers: authHeaders(), credentials: "same-origin", body: "{}" })
        .then(function (r) { return r.json().then(function (b) { return { ok: r.ok, body: b }; }); })
        .then(function (res) { if (res.ok) { me = res.body; var old = $("[data-mh-points]", page); if (old) old.remove(); mount(); } else join.disabled = false; })
        .catch(function () { join.disabled = false; });
    });
    fetch("/api/storefront/rewards/me", { headers: authHeaders(), credentials: "same-origin" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (body) { me = body; mount(); if (usePoints()) quote(); })
      .catch(function () {});
    new MutationObserver(function () { mount(); paintTotal(); }).observe(page, { childList: true, subtree: true });
  }

  function bookingsMine() {
    var box = $("[data-mh-mybookings]");
    if (!box || !token()) return;
    fetch("/api/storefront/bookings/mine", { headers: authHeaders(), credentials: "same-origin" })
      .then(function (r) { return r.json().then(function (b) { return { ok: r.ok, body: b }; }); })
      .then(function (res) {
        if (!res.ok) return;
        var list = Array.isArray(res.body) ? res.body : ((res.body && (res.body.bookings || res.body.data)) || []);
        box.hidden = false;
        $("[data-mh-mybookings-list]", box).innerHTML = list.length ? list.slice(0, 5).map(function (b) {
          var when = b.starts_at ? new Date(b.starts_at).toLocaleString() : "";
          return "<li><strong>" + esc(when) + "</strong> · " + esc(b.party_size) + " guests · " + esc(b.status) + (b.manage_url ? " · <a href=\"" + esc(b.manage_url) + "\">Manage</a>" : "") + "</li>";
        }).join("") : "<li>No bookings yet.</li>";
      }).catch(function () {});
  }

  function gifts() {
    $$("[data-mh-gift]").forEach(function (form) {
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var out = $("[data-mh-gift-out]", form.parentElement);
        var code = form.elements.code.value.trim();
        fetch("/api/storefront/gift-cards/balance", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ code: code })
        }).then(function (r) { return r.json().then(function (b) { return { ok: r.ok, status: r.status, body: b }; }); })
          .then(function (res) {
            var b = res.body || {};
            var why = { expired: "This card has expired.", inactive: "This card is switched off. Please ask the restaurant.", pending: "This card has not been paid for yet." }[b.status];
            out.textContent = !res.ok ? (res.status === 429 ? "Too many tries. Please wait 15 minutes and try again." : res.status === 404 ? "We could not find that card." : b.error || "The balance could not be checked.") :
              why || (b.item_reward ? (b.status === "active" ? "Good for: " + b.item_reward.name : "This voucher has been used.") : "Balance " + (b.display || b.balance || ""));
          }).catch(function () { out.textContent = "The balance could not be checked."; });
      });
    });
  }

  function saveSession(body) {
    var ses = {
      access_token: body.access_token,
      refresh_token: body.refresh_token,
      customer: body.customer || null,
      obtained_at: Date.now()
    };
    localStorage.setItem(sessionKey(), JSON.stringify(ses));
    window.authPending.clear();
    return ses;
  }

  function signInDialog() {
    var dlg = document.querySelector("[data-sign-in-dialog]");
    if (!dlg) return;
    var form = dlg.querySelector("[data-sign-in-form]");
    var codeForm = dlg.querySelector("[data-sign-in-code]");
    var emailHeld = "";
    var nameHeld = "";
    function open() {
      if (typeof dlg.showModal === "function" && !dlg.open) dlg.showModal();
      var waiting = window.authPending.get();
      if (waiting) { window.authPending.dismiss(false); showCode(waiting); } else showForm();
    }
    function showForm() {
      form.hidden = false;
      codeForm.hidden = true;
      dlg.removeAttribute("data-keep-open");
      if (!form.elements.name.value) form.elements.name.value = nameHeld;
      if (!form.elements.email.value) form.elements.email.value = emailHeld;
    }
    // While a code is on its way, a stray tap outside must not close the pop-up.
    function showCode(waiting) {
      emailHeld = waiting.email;
      nameHeld = waiting.name || nameHeld;
      dlg.querySelector("[data-sign-in-email]").textContent = emailHeld;
      form.hidden = true;
      codeForm.hidden = false;
      dlg.setAttribute("data-keep-open", "");
      countDown();
      codeForm.elements.otp.focus();
    }
    var resend = dlg.querySelector("[data-sign-in-resend]");
    var resendTimer = null;
    function countDown() {
      if (!resend) return;
      clearInterval(resendTimer);
      function tick() {
        var waiting = window.authPending.get();
        var left = waiting ? Math.ceil((waiting.resendAt - Date.now()) / 1000) : 0;
        resend.disabled = left > 0;
        resend.textContent = left > 0 ? "Resend code in " + left + "s" : "Resend code";
        if (left <= 0) clearInterval(resendTimer);
      }
      resendTimer = setInterval(tick, 1000);
      tick();
    }
    if (resend) resend.addEventListener("click", function () {
      var err = dlg.querySelector("[data-sign-in-code-error]");
      err.textContent = "";
      resend.disabled = true;
      fetch("/api/storefront/customer/auth/resend-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email: emailHeld })
      }).then(function (r) {
        if (!r.ok) throw new Error("resend");
        window.authPending.set({ email: emailHeld, name: nameHeld });
        countDown();
      }).catch(function () { resend.disabled = false; err.textContent = "We could not send a new code. Please try again shortly."; });
    });
    // Bring the code screen back after a reload or a trip to the email app, unless the customer closed it themselves.
    // The sign-in page and checkout show their own code step.
    function restore() {
      var waiting = window.authPending.get();
      if (!waiting || waiting.dismissed || dlg.open || token() || document.visibilityState !== "visible") return;
      if (/^\/(checkout|account)(\/|$)/.test(location.pathname)) return;
      open();
    }
    document.addEventListener("visibilitychange", restore);
    window.addEventListener("pageshow", restore);
    function close() { if (dlg.open) dlg.close(); }
    $$("[data-open-sign-in], [data-account-link]").forEach(function (el) {
      el.addEventListener("click", function (e) {
        if (token()) return;
        e.preventDefault();
        open();
      });
    });
    dlg.querySelectorAll("[data-close-dialog]").forEach(function (btn) {
      btn.addEventListener("click", function () { window.authPending.dismiss(true); close(); });
    });
    var back = dlg.querySelector("[data-sign-in-back]");
    if (back) back.addEventListener("click", function () { window.authPending.clear(); showForm(); });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var err = dlg.querySelector("[data-sign-in-error]");
      err.textContent = "";
      nameHeld = form.elements.name.value.trim();
      emailHeld = form.elements.email.value.trim();
      if (!nameHeld || !emailHeld) { err.textContent = "Enter your name and email."; return; }
      var btn = form.querySelector("button[type=submit]");
      btn.disabled = true;
      fetch("/api/storefront/customer/auth/initiate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email: emailHeld, full_name: nameHeld })
      }).then(function (r) { return r.json().then(function (b) { return { ok: r.ok, body: b }; }); })
        .then(function (res) {
          btn.disabled = false;
          if (!res.ok) { err.textContent = (res.body && res.body.error) || "We could not send the code."; return; }
          window.authPending.set({ email: emailHeld, name: nameHeld });
          showCode({ email: emailHeld, name: nameHeld });
        }).catch(function () { btn.disabled = false; err.textContent = "We could not send the code."; });
    });
    codeForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var err = dlg.querySelector("[data-sign-in-code-error]");
      err.textContent = "";
      var otp = codeForm.elements.otp.value.trim();
      if (!/^\d{6}$/.test(otp)) { err.textContent = "Enter the 6-digit code."; return; }
      var btn = codeForm.querySelector("button[type=submit]");
      btn.disabled = true;
      fetch("/api/storefront/customer/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email: emailHeld, otp: otp })
      }).then(function (r) { return r.json().then(function (b) { return { ok: r.ok, body: b }; }); })
        .then(function (res) {
          btn.disabled = false;
          if (!res.ok || !res.body || !res.body.access_token) {
            err.textContent = (res.body && res.body.error) || "That code is wrong or has expired.";
            return;
          }
          if (res.body.customer && nameHeld && !res.body.customer.full_name) res.body.customer.full_name = nameHeld;
          saveSession(res.body);
          close();
          showSignedIn();
          location.reload();
        }).catch(function () { btn.disabled = false; err.textContent = "We could not verify the code."; });
    });
  }

  function markAddresses() {
    if (location.hash !== "#addresses") return;
    var root = document.querySelector("[data-account-root]");
    if (!root) return;
    var tries = 0;
    var timer = setInterval(function () {
      var cards = root.querySelectorAll(".card");
      tries += 1;
      if (cards.length > 1) {
        cards[1].id = "addresses";
        cards[1].scrollIntoView({ block: "start" });
        clearInterval(timer);
      }
      if (tries > 150) clearInterval(timer);
    }, 200);
  }

  function accountMenu() {
    $$("[data-account-menu]").forEach(function (menu) {
      var link = menu.querySelector("[data-account-link]");
      var panel = menu.querySelector("[data-account-panel]");
      if (link && panel) {
        link.addEventListener("click", function (e) {
          if (!token()) return;
          e.preventDefault();
          var open = panel.hidden;
          panel.hidden = !open;
          link.setAttribute("aria-expanded", open ? "true" : "false");
          link.setAttribute("aria-haspopup", "menu");
        });
        document.addEventListener("click", function (e) {
          if (!menu.contains(e.target)) { panel.hidden = true; link.setAttribute("aria-expanded", "false"); }
        });
      }
      var out = menu.querySelector("[data-mh-sign-out]");
      if (out) out.addEventListener("click", signOut);
    });
    $$("[data-sign-out]").forEach(function (btn) {
      if (btn.closest("[data-account-menu]")) return;
      btn.addEventListener("click", signOut);
    });
  }

  function signOut() {
    var t = token();
    fetch("/api/storefront/customer/auth/logout", { method: "POST", headers: t ? { Authorization: "Bearer " + t } : {}, credentials: "same-origin" })
      .finally(function () {
        try { localStorage.removeItem(sessionKey()); sessionStorage.removeItem(sessionKey()); } catch (err) {}
        location.href = "/";
      });
  }

  function refreshSession() {
    var ses = session();
    if (!ses || !ses.refresh_token) return Promise.resolve("");
    return fetch("/api/storefront/customer/auth/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ refresh_token: ses.refresh_token })
    }).then(function (r) {
      if (!r.ok) return "";
      return r.json().then(function (d) {
        if (!d || !d.access_token) return "";
        saveSession(Object.assign({}, ses, d));
        return d.access_token;
      });
    }).catch(function () { return ""; });
  }

  function orderTracker() {
    var root = $("[data-order-root]");
    if (!root) return;
    var page = root.closest("[data-order-page]");
    var orderId = (page && page.dataset.orderId) || decodeURIComponent(location.pathname.split("/").pop() || "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)) return;
    var trackingUrl = (page && page.dataset.trackingUrl) || "";
    var liveSource = null;
    var lastOrder = null;
    var pollTimer = null;
    var retryTimer = null;
    var destroyed = false;

    function isTerminal(o) {
      return !!(o && (o.status === "completed" || o.status === "cancelled"));
    }

    function fmtTime(iso) {
      if (!iso) return "";
      try {
        var tz = (site().localization && site().localization.timezone) || undefined;
        return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
      } catch (e) { return ""; }
    }

    function computeSteps(o) {
      var st = String(o.status || "pending").toLowerCase();
      var ds = String(o.delivery_status || "").toLowerCase();
      var isDel = o.order_type === "delivery";
      var isDineIn = o.order_type === "dine_in";
      var orderRank = { pending: 0, confirmed: 1, preparing: 2, ready: 3, completed: 4 };
      var reached = function (target) {
        return st !== "cancelled" && (orderRank[st] || 0) >= (orderRank[target] || 0);
      };
      var arrived = ds === "arrived" || Boolean(o.delivery_arrived_at);
      var delivered = ds === "delivered" || Boolean(o.delivery_delivered_at) || st === "completed";
      var inTransit = ds === "in_transit" || arrived;
      var pickedUp = ds === "picked_up" || inTransit || delivered || Boolean(o.delivery_picked_up_at);
      var assigned = ds === "assigned" || pickedUp || Boolean(o.delivery_assigned_at);

      var items;
      var title;
      if (isDel) {
        items = [
          { label: "Order placed", time: fmtTime(o.created_at), done: true },
          { label: "Confirmed", time: fmtTime(o.confirmed_at), done: reached("confirmed") || assigned },
          { label: "Preparing", time: fmtTime(o.preparing_at), done: reached("ready") || pickedUp },
          { label: "Picked up by rider", time: fmtTime(o.delivery_picked_up_at), done: pickedUp },
          { label: "On the way", time: fmtTime(o.delivery_arrived_at), done: delivered },
          { label: "Delivered", time: fmtTime(o.delivery_delivered_at || o.completed_at), done: delivered }
        ];
        if (st === "cancelled") title = "Order cancelled";
        else if (delivered) title = "Order delivered";
        else if (arrived) title = "Rider has arrived";
        else if (ds === "in_transit") title = "Rider is on the way";
        else if (ds === "picked_up" || o.delivery_picked_up_at) title = "Order picked up by rider";
        else if (assigned && st === "ready") title = "Rider assigned";
        else if (st === "ready") title = "Ready — waiting for a rider";
        else if (st === "preparing") title = assigned ? "Kitchen is preparing your order · Rider assigned" : "Kitchen is preparing your order";
        else if (st === "confirmed") title = "Order confirmed";
        else title = "Waiting for restaurant confirmation";
      } else {
        items = [
          { label: "Order placed", time: fmtTime(o.created_at), done: true },
          { label: "Confirmed", time: fmtTime(o.confirmed_at), done: reached("confirmed") },
          { label: "Preparing", time: fmtTime(o.preparing_at), done: reached("ready") },
          { label: isDineIn ? "Ready to serve" : "Ready for pickup", time: fmtTime(o.ready_at), done: reached("ready") },
          { label: isDineIn ? "Served" : "Collected", time: fmtTime(o.completed_at), done: st === "completed" }
        ];
        var nonDelTitles = {
          pending: "Waiting for restaurant confirmation",
          confirmed: "Order confirmed",
          preparing: "Kitchen is preparing your order",
          ready: isDineIn ? "Ready to serve" : "Ready for pickup",
          completed: isDineIn ? "Order served" : "Order collected",
          cancelled: "Order cancelled"
        };
        title = nonDelTitles[st] || ("Status: " + st);
      }

      var currentIdx = -1;
      if (st !== "cancelled") {
        for (var i = 0; i < items.length; i++) {
          if (!items[i].done) { currentIdx = i; break; }
        }
      }
      return { st: st, isDel: isDel, currentIdx: currentIdx, title: title, items: items };
    }

    function renderTracker(o) {
      if (!o || !o.id) return;
      lastOrder = o;
      var detail = $(".order-detail", root);
      if (!detail) return;
      var box = $("[data-mh-tracker]", detail);
      if (!box) {
        box = document.createElement("section");
        box.className = "card order-tracker";
        box.setAttribute("data-mh-tracker", "");
        detail.insertBefore(box, detail.firstChild);
      }
      var info = computeSteps(o);
      var terminal = info.st === "completed" || info.st === "cancelled";
      var pillCls = info.st === "completed" ? "live-pill is-done" : (info.st === "cancelled" ? "live-pill is-bad" : "live-pill");
      var pillText = info.st === "completed" ? "Completed" : (info.st === "cancelled" ? "Cancelled" : "Live updates");
      var eta = (!terminal && o.estimated_ready_minutes) ? ("Estimated time: ~" + o.estimated_ready_minutes + " mins") : (o.cancel_reason || "");

      var html = "<div class=\"tracker-head\"><div><h2 class=\"tracker-title\">" + esc(info.title) + "</h2>" +
        (eta ? "<p class=\"tracker-sub\">" + esc(eta) + "</p>" : "") +
        "</div><span class=\"" + pillCls + "\">" + (!terminal ? "<span class=\"live-dot\" aria-hidden=\"true\"></span>" : "") + esc(pillText) + "</span></div>";

      if (info.st !== "cancelled") {
        html += "<ol class=\"tracker-steps" + (info.isDel ? " is-delivery" : "") + "\">";
        info.items.forEach(function (step, idx) {
          var cls = "tracker-step" + (step.done ? " is-done" : (idx === info.currentIdx ? " is-current" : ""));
          var mark = step.done ? "✓" : String(idx + 1);
          html += "<li class=\"" + cls + "\"><span class=\"tracker-step__dot\" aria-hidden=\"true\">" + mark + "</span><div><div class=\"tracker-step__label\">" +
            esc(step.label) + "</div>" + (step.time ? "<div class=\"tracker-step__time\">" + esc(step.time) + "</div>" : "") + "</div></li>";
        });
        html += "</ol>";
      }
      box.innerHTML = html;

      // Replace the external-tracking-app nag box when no external URL is configured
      var trackBox = $(".track-box", detail);
      if (trackBox && !trackingUrl) {
        if (o.tracking_code && !terminal) {
          var codeHtml = "<h3 style=\"margin:0 0 6px;font-size:1rem\">Order reference</h3><p style=\"display:flex;flex-wrap:wrap;gap:8px;align-items:center\">" +
            "<span>Tracking code:</span><span class=\"code-chip\"><span>" + esc(o.tracking_code) + "</span></span></p>";
          if (trackBox.getAttribute("data-mh-cleaned") !== o.status) {
            trackBox.setAttribute("data-mh-cleaned", o.status);
            trackBox.innerHTML = codeHtml;
          }
        } else {
          trackBox.hidden = true;
        }
      }
    }

    function fetchOrder() {
      var tok = token();
      if (!tok) return Promise.resolve(null);
      return fetch("/api/storefront/orders/" + encodeURIComponent(orderId), { headers: { Authorization: "Bearer " + tok }, credentials: "same-origin" })
        .then(function (r) {
          if (r.status === 401) {
            return refreshSession().then(function (fresh) {
              if (!fresh) return null;
              return fetch("/api/storefront/orders/" + encodeURIComponent(orderId), { headers: { Authorization: "Bearer " + fresh }, credentials: "same-origin" })
                .then(function (r2) { return r2.ok ? r2.json() : null; });
            });
          }
          return r.ok ? r.json() : null;
        })
        .then(function (body) {
          var o = body && body.order && body.order.id ? body.order : body;
          if (o && o.id) renderTracker(o);
          return o;
        }).catch(function () { return null; });
    }

    function stopTimers() {
      if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
      if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
    }

    function stopLive() {
      stopTimers();
      if (liveSource) { liveSource.close(); liveSource = null; }
    }

    function triggerRefresh() {
      if (!root.isConnected) return;
      if (root.dataset.mhRef === "1") {
        window.dispatchEvent(new CustomEvent("mh:order-refresh"));
      } else {
        fetchOrder();
      }
    }

    function startPolling() {
      if (pollTimer || isTerminal(lastOrder) || destroyed) return;
      pollTimer = setInterval(function () {
        if (destroyed || !root.isConnected || isTerminal(lastOrder)) { stopLive(); return; }
        if (!document.hidden) triggerRefresh();
      }, 4000);
    }

    function startLive(o) {
      if (o) lastOrder = o;
      if (destroyed || !lastOrder || isTerminal(lastOrder)) { stopLive(); return; }
      if (!window.EventSource) { startPolling(); return; }
      if (liveSource) return;
      var tok = token();
      if (!tok) return;
      try {
        liveSource = new EventSource("/api/storefront/orders/" + encodeURIComponent(orderId) + "/stream?token=" + encodeURIComponent(tok));
        liveSource.onopen = function () {
          if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
        };
        liveSource.onmessage = function (e) {
          // The website shows the order's status, not the rider's position.
          if (/"type":"(rider_location|chat_message)"/.test(e.data)) return;
          triggerRefresh();
        };
        liveSource.onerror = function () {
          if (liveSource) { liveSource.close(); liveSource = null; }
          if (!isTerminal(lastOrder) && !destroyed) {
            startPolling();
            if (!retryTimer) {
              retryTimer = setTimeout(function () {
                retryTimer = null;
                startLive(lastOrder);
              }, 8000);
            }
          }
        };
      } catch (e) { startPolling(); }
    }

    window.addEventListener("mh:order-loaded", function (ev) {
      var o = ev && ev.detail;
      if (!o || !o.id) return;
      renderTracker(o);
      if (isTerminal(o)) stopLive();
      else startLive(o);
    });
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden && lastOrder && !isTerminal(lastOrder)) {
        triggerRefresh();
        startLive(lastOrder);
      }
    });

    fetchOrder().then(function (o) { startLive(o); });
    new MutationObserver(function () {
      if (lastOrder && $(".order-detail", root) && !$("[data-mh-tracker]", root)) renderTracker(lastOrder);
    }).observe(root, { childList: true });
  }

  // My orders: while one is in progress, keep the status of the listed orders
  // current without a reload (theme.js draws the list, this updates the pills).
  function ordersList() {
    var root = $("[data-orders-root]"); if (!root) return;
    // Same wording and colours as the status pills theme.js draws.
    var TONES = { pending: ["Waiting for the restaurant to confirm", "warn"], confirmed: ["Confirmed", "ok"], preparing: ["Being prepared", "ok"], ready: ["Ready", "ok"], completed: ["Completed", "muted"], cancelled: ["Cancelled", "error"] };
    var known = {}, timer, seen = false;
    function tick() {
      clearTimeout(timer);
      if (document.hidden || !token() || !root.isConnected) return;
      fetch("/api/storefront/orders?limit=20&offset=0", { headers: authHeaders(), credentials: "same-origin" }).then(function (r) {
        if (r.status === 401) return refreshSession().then(function (t) { return t ? { orders: null } : null; });
        return r.ok ? r.json() : { orders: null };
      }).then(function (body) {
        if (!body) return;
        var active = !seen; if (body.orders) seen = true;
        (body.orders || []).forEach(function (o) {
          if (o.status !== "completed" && o.status !== "cancelled") active = true;
          if (known[o.id] && known[o.id] !== o.status) {
            var pill = $("a[href$='" + o.id + "'] .status-pill", root), tone = TONES[o.status];
            if (pill && tone) { pill.className = "status-pill status-pill--" + tone[1]; pill.textContent = tone[0]; }
          }
          known[o.id] = o.status;
        });
        if (active || !body.orders) timer = setTimeout(tick, 5000);
      }).catch(function () { timer = setTimeout(tick, 5000); });
    }
    document.addEventListener("visibilitychange", function () { if (!document.hidden) tick(); });
    tick();
  }

  // Product pop-up on a phone: swipe down to close, and it slides down however it is closed.
  function itemSheetSwipe() {
    var dlg = $("[data-item-dialog]"); if (!dlg || !window.matchMedia) return;
    var phone = matchMedia("(max-width: 767px)"), calm = matchMedia("(prefers-reduced-motion: reduce)");
    var t0 = null, closing = false;
    function place(y) {
      dlg.style.transform = y ? "translateY(" + y + "px)" : "";
      dlg.style.setProperty("--sheet-dim", String(Math.max(0, 1 - y / (dlg.offsetHeight || 1))));
    }
    function clear() { closing = false; t0 = null; dlg.classList.remove("is-dragging", "is-sliding"); dlg.style.transform = ""; dlg.style.removeProperty("--sheet-dim"); }
    function slideAway() {
      if (closing || !dlg.open) return;
      if (!phone.matches || calm.matches) { dlg.close(); return; }
      closing = true;
      dlg.classList.remove("is-dragging"); dlg.classList.add("is-sliding");
      void dlg.offsetHeight;
      place(dlg.offsetHeight);
      setTimeout(function () { if (closing && dlg.open) dlg.close(); clear(); }, 240);
    }
    dlg.addEventListener("close", clear);
    dlg.addEventListener("cancel", function (e) { if (phone.matches && !calm.matches) { e.preventDefault(); slideAway(); } });
    document.addEventListener("click", function (e) {
      if (!dlg.open || !phone.matches || calm.matches || !e.target.closest) return;
      var away = false;
      if (e.target === dlg && e.detail > 0) { var r = dlg.getBoundingClientRect(); away = e.clientY < r.top; }
      if (away || (dlg.contains(e.target) && e.target.closest("[data-close-dialog]"))) { e.preventDefault(); e.stopPropagation(); slideAway(); }
    }, true);
    dlg.addEventListener("touchstart", function (e) {
      t0 = null;
      if (closing || !phone.matches || e.touches.length !== 1 || e.target === dlg || e.target.closest("textarea, select, input[type=range]")) return;
      var list = e.target.closest(".item-sheet__scroll");
      if (list && list.scrollTop > 0) return;
      t0 = { x: e.touches[0].clientX, y: e.touches[0].clientY, at: Date.now(), from: 0, dy: 0, on: false };
    }, { passive: true });
    dlg.addEventListener("touchmove", function (e) {
      if (!t0) return;
      if (e.touches.length !== 1) { settle(false); return; }
      var dx = e.touches[0].clientX - t0.x, dy = e.touches[0].clientY - t0.y;
      if (!t0.on) {
        if (!dx && !dy) return;
        if (dy <= 0 || Math.abs(dx) > dy || !e.cancelable) { t0 = null; return; }
        t0.on = true; dlg.classList.remove("is-sliding"); dlg.classList.add("is-dragging");
      }
      if (e.cancelable) e.preventDefault();
      var now = Date.now();
      if (now - t0.at > 60) { t0.at = now; t0.from = t0.dy; }
      t0.dy = Math.max(0, dy); place(t0.dy);
    }, { passive: false });
    function settle(done) {
      var g = t0; t0 = null;
      if (!g || !g.on) return;
      var fast = g.dy > 40 && (g.dy - g.from) / Math.max(16, Date.now() - g.at) > 0.4;
      if (done && (fast || g.dy > Math.min(140, dlg.offsetHeight * 0.25))) { slideAway(); return; }
      dlg.classList.remove("is-dragging"); dlg.classList.add("is-sliding"); void dlg.offsetHeight; place(0);
      setTimeout(function () { if (!closing && !t0) dlg.classList.remove("is-sliding"); }, 240);
    }
    dlg.addEventListener("touchend", function () { settle(true); });
    dlg.addEventListener("touchcancel", function () { settle(false); });
  }

  // While the restaurant is closed: says when it opens, and shows the pop-up
  // once in a visit. The page offers a fresh start when opening time comes.
  function closedNotice() {
    var src = $("[data-closed-info]"); if (!src) return;
    var info = {}; try { info = JSON.parse(src.textContent || "{}"); } catch (e) {}
    var days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    function minutes(t) {
      var m = /^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i.exec(String(t || "").trim()); if (!m) return null;
      var h = Number(m[1]); if (m[3]) h = h % 12 + (/pm/i.test(m[3]) ? 12 : 0);
      return h * 60 + Number(m[2]);
    }
    function next() {
      var day, now;
      try {
        var p = {};
        new Intl.DateTimeFormat("en-GB", { timeZone: info.timezone || undefined, weekday: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
        day = days.indexOf(p.weekday); now = Number(p.hour) * 60 + Number(p.minute);
      } catch (e) { return null; }
      if (day < 0 || isNaN(now)) return null;
      for (var d = 0; d <= 7; d++) {
        var name = days[(day + d) % 7], row = (info.hours || []).filter(function (h) { return h.day === name && !h.closed; })[0];
        var at = row ? minutes(row.open) : null;
        if (at == null || (d === 0 && at <= now)) continue;
        return { wait: d * 1440 + at - now, text: "We open " + (d === 0 ? "today" : d === 1 ? "tomorrow" : "on " + name) + " at " + row.open.replace(/:00(?=\s*[AP]M)/i, "").replace(/\s+/g, "\u00a0") + "." };
      }
      return null;
    }
    var bar = $("[data-closed-bar]"), dlg = $("[data-closed-dialog]"), opensAt = 0;
    function say() {
      var n = next();
      if (n && !opensAt) opensAt = Date.now() + n.wait * 60000;
      $$("[data-closed-when]").forEach(function (el) { el.textContent = n ? n.text : ""; if (dlg && dlg.contains(el)) el.hidden = !n; });
    }
    function tick() {
      if (!opensAt || Date.now() < opensAt) { say(); return; }
      clearInterval(timer);
      if (dlg && dlg.open) dlg.close();
      if (!bar) return;
      bar.classList.add("is-open-now");
      $("[data-closed-title]", bar).textContent = "We're open now.";
      $("[data-closed-when]", bar).textContent = "";
      var link = $("[data-closed-link]", bar); link.textContent = "Start your order"; link.href = location.href;
      link.addEventListener("click", function (e) { e.preventDefault(); location.reload(); });
    }
    say();
    var timer = setInterval(tick, 30000);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) tick(); });
    if (!dlg || typeof dlg.showModal !== "function") return;
    var key = sessionKey().replace(/session$/, "closed-seen");
    try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, "1"); } catch (e) {}
    dlg.addEventListener("click", function (e) { if (e.target === dlg || e.target.closest("[data-close-dialog]")) dlg.close(); });
    dlg.showModal();
    $("#closed-dialog-title", dlg).focus();
  }

  function start() { closedNotice(); showSignedIn(); itemSheetSwipe(); afterSignIn(); book(); rewards(); pointsInCart(); checkoutPoints(); bookingsMine(); gifts(); signInDialog(); accountMenu(); markAddresses(); orderTracker(); ordersList(); window.addEventListener("hashchange", markAddresses); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
