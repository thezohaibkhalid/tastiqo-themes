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
  function token() {
    var data = site();
    var key = "rs:" + ((data.restaurant && data.restaurant.id) || location.host) + ":session";
    try {
      var raw = sessionStorage.getItem(key);
      var ses = raw ? JSON.parse(raw) : null;
      return ses && ses.access_token ? ses.access_token : "";
    } catch (e) { return ""; }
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
    $$("[data-mh-when-signed]").forEach(function (el) { el.hidden = !token(); });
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

  function rewards() {
    var root = $("[data-mh-rewards]");
    if (!root || root.getAttribute("data-enabled") !== "1") return;
    var body = $("[data-mh-rewards-body]", root);
    var t = token();
    if (!t) return;
    var headers = authHeaders();
    Promise.all([
      fetch("/api/storefront/rewards/me", { headers: headers, credentials: "same-origin" }).then(function (r) { return r.json().then(function (b) { return { ok: r.ok, body: b }; }); }),
      fetch("/api/storefront/rewards/catalog", { credentials: "same-origin" }).then(function (r) { return r.json().then(function (b) { return { ok: r.ok, body: b }; }); })
    ]).then(function (pair) {
      var me = pair[0].ok ? pair[0].body : null;
      var cat = pair[1].ok ? pair[1].body : null;
      var balance = me && me.balance && (me.balance.display || me.balance.points);
      var items = (cat && (cat.items || cat.catalog)) || [];
      var shop = items.map(function (it) {
        var img = it.image_url ? "<img src=\"" + esc(it.image_url) + "\" alt=\"\">" : "";
        return "<article>" + img + "<div><strong>" + esc(it.name) + "</strong><span>" + esc(it.reward_price) + " points</span><button type=\"button\" class=\"btn btn--primary btn--sm\" data-redeem=\"" + esc(it.id) + "\">Get this</button></div></article>";
      }).join("");
      body.innerHTML = "<p class=\"lead\">" + (balance ? "You have " + esc(balance) : "You are signed in") + "</p>" +
        (shop ? "<h2>Rewards shop</h2><div class=\"reward-shop\">" + shop + "</div>" : "<p class=\"muted\">No dishes are in the rewards shop yet.</p>") +
        "<p class=\"muted\" data-mh-reward-note></p>";
      body.addEventListener("click", function (e) {
        var btn = e.target.closest && e.target.closest("[data-redeem]");
        if (!btn) return;
        btn.disabled = true;
        fetch("/api/storefront/rewards/redeem", {
          method: "POST",
          headers: authHeaders(),
          credentials: "same-origin",
          body: JSON.stringify({ product_id: btn.getAttribute("data-redeem"), quantity: 1, branch_id: root.getAttribute("data-branch") || undefined })
        }).then(function (r) { return r.json().then(function (b) { return { ok: r.ok, body: b }; }); })
          .then(function (res) {
            var note = $("[data-mh-reward-note]", body);
            note.textContent = res.ok ? "Added. Your new balance is ready on this page when you refresh." : ((res.body && (res.body.error || res.body.message)) || "That dish could not be taken.");
            btn.disabled = false;
          });
      });
    }).catch(function () {});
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
        }).then(function (r) { return r.json().then(function (b) { return { ok: r.ok, body: b }; }); })
          .then(function (res) {
            out.textContent = res.ok ? ("Balance " + (res.body.display || res.body.balance || "")) : "We could not find that card.";
          }).catch(function () { out.textContent = "The balance could not be checked."; });
      });
    });
  }

  function accountMenu() {
    var menu = document.querySelector("[data-account-menu]");
    if (!menu) return;
    var link = menu.querySelector("[data-account-link]");
    var panel = menu.querySelector("[data-account-panel]");
    if (link && panel) {
      link.addEventListener("click", function (e) {
        if (!token()) return;
        e.preventDefault();
        panel.hidden = !panel.hidden;
      });
      document.addEventListener("click", function (e) {
        if (!menu.contains(e.target)) panel.hidden = true;
      });
    }
    var out = menu.querySelector("[data-mh-sign-out]");
    if (out) out.addEventListener("click", function () {
      var t = token();
      fetch("/api/storefront/customer/auth/logout", { method: "POST", headers: t ? { Authorization: "Bearer " + t } : {}, credentials: "same-origin" })
        .finally(function () {
          try {
            var data = site();
            sessionStorage.removeItem("rs:" + ((data.restaurant && data.restaurant.id) || location.host) + ":session");
          } catch (err) {}
          location.href = "/";
        });
    });
  }

  function start() { showSignedIn(); afterSignIn(); book(); rewards(); bookingsMine(); gifts(); accountMenu(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
