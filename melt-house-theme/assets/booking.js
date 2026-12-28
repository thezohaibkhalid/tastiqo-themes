/* Book a table pop-up. Needs window.mhSession from features.js. */
(function () {
  "use strict";
  var dlg = document.querySelector("[data-book-dialog]");
  if (!dlg || typeof dlg.showModal !== "function") return; // the buttons go to the booking page instead
  var S = null; // window.mhSession, ready once features.js has run
  var api = dlg.dataset.api, page = dlg.dataset.page, draftKey = "mh:booking";
  var cfg = null, dates = [], seq = 0, sending = false, openedFrom = null;
  var st = { branch: null, party: 2, date: "", time: "", step: "pick", started: 0, key: "", codeFor: "", resendAt: 0 };

  function $(s, r) { return (r || dlg).querySelector(s); }
  function all(s, r) { return Array.prototype.slice.call((r || dlg).querySelectorAll(s)); }
  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function newKey() { return window.crypto && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random(); }
  function people(n) { return n + (n === 1 ? " person" : " people"); }
  function day(iso, o) { o.timeZone = "UTC"; return new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", o); }
  function clock(hm) {
    var p = hm.split(":").map(Number), h = p[0] % 12 || 12;
    return h + (p[1] ? ":" + (p[1] < 10 ? "0" : "") + p[1] : "") + "\u00a0" + (p[0] < 12 ? "am" : "pm");
  }
  function branch() { return (cfg && cfg.branches.filter(function (b) { return b.id === st.branch; })[0]) || null; }
  function callLink(b) { return b && b.phone ? "<a href=\"tel:" + esc(b.phone.replace(/[\s-]/g, "")) + "\">" + esc(b.phone) + "</a>" : ""; }
  function summary() {
    var b = branch();
    return "<strong>" + esc(day(st.date, { weekday: "long", day: "numeric", month: "long" })) + ", " + esc(clock(st.time)) + "</strong><span>" + esc(people(st.party)) + (b ? " · " + esc(b.name) : "") + "</span>";
  }

  function call(path, opts) {
    opts = opts || {};
    var h = { "Content-Type": "application/json" }, t = S.token();
    if (opts.auth && t) h.Authorization = "Bearer " + t;
    if (opts.key) h["Idempotency-Key"] = opts.key;
    return fetch(path, { method: opts.body ? "POST" : "GET", headers: h, credentials: "same-origin", body: opts.body ? JSON.stringify(opts.body) : undefined })
      .catch(function () { throw { message: "We couldn't reach the restaurant. Check your internet and try again." }; })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (b) {
          if (!r.ok) throw { message: b.error || "Something went wrong. Please try again.", code: b.error_code, status: r.status, body: b };
          return b;
        });
      });
  }

  function error(msg) {
    all("[data-book-error]").forEach(function (el) { el.textContent = el.closest("[data-book-step]").dataset.bookStep === st.step ? msg || "" : ""; });
  }
  function show(step, title) {
    st.step = step;
    all("[data-book-step]").forEach(function (el) { el.hidden = el.dataset.bookStep !== step; });
    $("[data-book-back]").hidden = step !== "details" && step !== "code";
    var h = $("[data-book-title]");
    h.textContent = title || h.dataset.start;
    error("");
    all("[data-book-summary]").forEach(function (el) { el.innerHTML = st.time ? summary() : ""; });
    all(".sheet__body").forEach(function (el) { el.scrollTop = 0; });
    h.focus({ preventScroll: true });
    keep();
  }

  // The choice survives a reload or a trip to the email app, for this visit only.
  function keep() {
    try {
      if (st.step === "done" || !st.date) { sessionStorage.removeItem(draftKey); return; }
      var f = $("[data-book-details]").elements, d = {};
      ["name", "phone", "email", "occasion", "allergies", "notes"].forEach(function (k) { d[k] = f[k].value; });
      sessionStorage.setItem(draftKey, JSON.stringify({ at: Date.now(), st: st, details: d }));
    } catch (e) {}
  }
  function draft() {
    try {
      var d = JSON.parse(sessionStorage.getItem(draftKey) || "null");
      return d && Date.now() - d.at < 30 * 60000 ? d : null;
    } catch (e) { return null; }
  }
  function fill(d) {
    var f = $("[data-book-details]").elements;
    Object.keys(d || {}).forEach(function (k) { if (d[k] && f[k]) f[k].value = d[k]; });
    if (d && (d.occasion || d.allergies || d.notes)) $(".book-extra").open = true;
  }

  /* ---- choosing ---- */
  function chips(box, name, list) {
    box.innerHTML = list.map(function (o) {
      return "<label class=\"book-pick" + (o.cls ? " " + o.cls : "") + "\"><input type=\"radio\" name=\"" + name + "\" value=\"" + esc(o.value) + "\"" + (o.on ? " checked" : "") + (o.off ? " disabled" : "") + (o.label ? " aria-label=\"" + esc(o.label) + "\"" : "") + "><span>" + o.html + "</span></label>";
    }).join("");
  }
  function drawBranches() {
    $("[data-book-branches-group]").hidden = cfg.branches.length < 2;
    chips($("[data-book-branches]"), "mhb_branch", cfg.branches.map(function (b) {
      return { value: b.id, on: b.id === st.branch, cls: "book-pick--branch", html: "<strong>" + esc(b.name) + "</strong>" + (b.address ? "<small>" + esc(b.address) + "</small>" : "") };
    }));
  }
  function drawParty() {
    var b = branch(), max = Math.min(b.max_party, 20), list = [];
    if (st.party < b.min_party || st.party > max) st.party = Math.min(Math.max(2, b.min_party), max);
    for (var n = b.min_party; n <= max; n++) list.push({ value: n, on: n === st.party, html: String(n), label: people(n) });
    chips($("[data-book-parties]"), "mhb_party", list);
    $("[data-book-larger]").innerHTML = "More than " + max + "? " + (b.phone ? "Please call us on " + callLink(b) + "." : "Please call the restaurant.");
    var m = $("[data-book-message]");
    m.textContent = b.message || "";
    m.hidden = !b.message;
    var e = $("[data-book-details]").elements.email;
    e.required = true; // the code and the confirmation go there
  }
  function drawDates() {
    var list = dates.slice();
    if (st.date && !list.some(function (d) { return d.date === st.date; })) list.unshift({ date: st.date, open: true });
    chips($("[data-book-dates]"), "mhb_date", list.map(function (d) {
      return { value: d.date, on: d.date === st.date, off: !d.open, cls: "book-pick--day", label: day(d.date, { weekday: "long", day: "numeric", month: "long" }) + (d.open ? "" : ", closed"),
        html: "<small>" + (d.date === cfg.today ? "Today" : esc(day(d.date, { weekday: "short" }))) + "</small><strong>" + esc(day(d.date, { day: "numeric" })) + "</strong><small>" + esc(day(d.date, { month: "short" })) + "</small>" };
    }));
    var on = $("[data-book-dates] input:checked");
    if (on) { var row = $("[data-book-dates]"), cell = on.parentElement; if (cell.offsetLeft < row.scrollLeft || cell.offsetLeft + cell.offsetWidth > row.scrollLeft + row.clientWidth) row.scrollLeft = cell.offsetLeft - 16; }
  }
  function drawNext() {
    var btn = $("[data-book-next]");
    btn.disabled = !st.time;
    btn.textContent = st.time ? "Continue: " + day(st.date, { weekday: "short", day: "numeric", month: "short" }) + ", " + clock(st.time) : "Choose a time";
  }
  function note(html) { $("[data-book-times]").innerHTML = "<p class=\"book-note\">" + html + "</p>"; }

  function loadDates() {
    var mine = ++seq;
    st.time = ""; drawNext();
    note("Looking for tables…");
    return call(api + "/dates?branch_id=" + encodeURIComponent(st.branch) + "&days=21").then(function (r) {
      if (mine !== seq) return;
      dates = r.dates || [];
      var known = dates.filter(function (d) { return d.date === st.date; })[0];
      if (!st.date || (known && !known.open)) st.date = (dates.filter(function (d) { return d.open; })[0] || {}).date || "";
      drawDates();
      return loadTimes();
    }).catch(function (e) { if (mine === seq) failed(e, loadDates); });
  }
  function loadTimes(keepTime) {
    var mine = ++seq, b = branch();
    st.time = ""; drawNext(); error("");
    if (!st.date) { note("No days are open for booking right now." + (b.phone ? " Please call us on " + callLink(b) + "." : "")); return Promise.resolve(); }
    note("Looking for tables…");
    return call(api + "/availability?branch_id=" + encodeURIComponent(st.branch) + "&date=" + st.date + "&party_size=" + st.party).then(function (r) {
      if (mine !== seq) return;
      var free = (r.slots || []).filter(function (s) { return s.available; });
      if (!free.length) {
        var callUs = b.phone ? " or call us on " + callLink(b) : "";
        note({ closed: "We're closed on this day. Please choose another", no_service: "We don't take bookings on this day. Please choose another", too_far: "That day is too far ahead. Please choose a sooner one", past: "That day has passed. Please choose another",
          too_large: "We can't seat " + people(st.party) + " online. Try a smaller group" }[r.reason] ||
          "No tables left for " + people(st.party) + " on this day. Please try another day");
        var p = $("[data-book-times] p"); p.innerHTML += callUs + ".";
        return;
      }
      var groups = [];
      free.forEach(function (s) {
        var g = groups.filter(function (x) { return x.name === s.period; })[0];
        if (!g) groups.push(g = { name: s.period, slots: [] });
        g.slots.push(s);
      });
      var box = $("[data-book-times]");
      box.innerHTML = groups.map(function (g) { return (groups.length > 1 ? "<h3 class=\"book-period\">" + esc(g.name) + "</h3>" : "") + "<div class=\"book-times\"></div>"; }).join("");
      all(".book-times", box).forEach(function (el, i) {
        chips(el, "mhb_time", groups[i].slots.map(function (s) { return { value: s.time, html: esc(clock(s.time)), on: s.time === keepTime }; }));
      });
      if (keepTime && free.some(function (s) { return s.time === keepTime; })) st.time = keepTime;
      drawNext();
    }).catch(function (e) { if (mine === seq) failed(e, function () { loadTimes(keepTime); }); });
  }
  function failed(e, again) {
    note(esc(e.message) + " <button type=\"button\" class=\"link-btn\" data-book-again>Try again</button>");
    $("[data-book-again]").addEventListener("click", again);
  }

  dlg.addEventListener("change", function (e) {
    var t = e.target;
    if (t.name === "mhb_branch") { st.branch = t.value; st.date = ""; drawParty(); loadDates(); }
    else if (t.name === "mhb_party") { st.party = Number(t.value); loadTimes(st.time); }
    else if (t.name === "mhb_date") { st.date = t.value; loadTimes(st.time); }
    else if (t.name === "mhb_time") { st.time = t.value; drawNext(); }
    else if (t.matches("[data-book-other-date]") && t.value) { st.date = t.value; drawDates(); loadTimes(st.time); }
    keep();
  });

  $("[data-book-next]").addEventListener("click", function () {
    var b = branch();
    if (!st.time) return;
    // A card deposit or a robot check is handled on the booking page.
    if ((b.deposit && st.party >= b.deposit.from_party_size) || (b.captcha_required && cfg.captcha)) {
      location.href = page + "?branch=" + encodeURIComponent(st.branch) + "&party=" + st.party + "&date=" + st.date + "&time=" + encodeURIComponent(st.time);
      return;
    }
    var f = $("[data-book-details]").elements, who = S.customer();
    if (!f.name.value) f.name.value = who.full_name || who.name || "";
    if (!f.phone.value) f.phone.value = who.phone || "";
    if (!f.email.value) f.email.value = who.email || "";
    st.key = newKey();
    show("details", "Your details");
  });

  /* ---- booking ---- */
  function busy(on) {
    sending = on;
    all("button[type=submit]").forEach(function (b) { b.disabled = on; b.classList.toggle("is-busy", on); });
  }
  function payload(code) {
    var f = $("[data-book-details]").elements;
    function v(k) { return f[k].value.trim(); }
    return { branch_id: st.branch, date: st.date, time: st.time, party_size: st.party, guest: { name: v("name"), phone: v("phone"), email: v("email") },
      occasion: v("occasion"), allergies: v("allergies"), notes: v("notes"), website: f.website.value, form_started_at: st.started, phone_code: code || "" };
  }
  function book(code, retried) {
    return call(api + "/", { auth: true, key: st.key, body: payload(code) }).then(function (r) {
      if (r.verification_required) { st.key = newKey(); askCode("phone", r.message); return; }
      done(r);
    }).catch(function (e) {
      if (e.status === 401 && !retried) return S.refresh().then(function (t) { return t ? book(code, true) : emailCode(); });
      if (e.code === "code_recently_sent") { askCode("phone", e.message); return; }
      if (e.code === "slot_unavailable" || e.code === "closed" || e.code === "date_past") {
        show("pick");
        return loadTimes().then(function () { error(e.code === "slot_unavailable" ? "Sorry, that table has just gone. Please choose another time." : e.message); });
      }
      if (e.code !== "invalid_code") st.key = newKey();
      throw e;
    });
  }
  function emailCode() {
    var g = payload().guest;
    return call("/api/storefront/customer/auth/initiate", { body: { email: g.email, full_name: g.name } }).then(function () { askCode("email"); });
  }
  function askCode(kind, msg) {
    var f = $("[data-book-details]").elements, first = st.step !== "code";
    st.codeFor = kind;
    st.resendAt = Date.now() + 30000;
    if (first) { $("[data-book-code]").elements.code.value = ""; show("code", kind === "phone" ? "Check your messages" : "Check your email"); }
    codeText(msg || "We've sent a code to " + f.email.value.trim() + ". Enter it to book your table.");
    countDown();
    $("[data-book-code]").elements.code.focus();
  }
  function codeText(t) { $("[data-book-code-text]").textContent = t; }
  var ticker = null;
  function countDown() {
    var btn = $("[data-book-resend]");
    clearInterval(ticker);
    function tick() {
      var left = Math.ceil((st.resendAt - Date.now()) / 1000);
      btn.disabled = left > 0;
      btn.textContent = left > 0 ? "Resend code in " + left + "s" : "Resend code";
      if (left <= 0) clearInterval(ticker);
    }
    ticker = setInterval(tick, 1000);
    tick();
  }
  function run(p) {
    busy(true);
    error("");
    p.catch(function (e) { error(e.message || "Something went wrong. Please try again."); }).then(function () { busy(false); keep(); });
  }

  $("[data-book-details]").addEventListener("submit", function (e) {
    e.preventDefault();
    if (sending) return;
    var f = this.elements, bad = null;
    ["name", "phone", "email"].forEach(function (k) {
      var v = f[k].value.trim(), ok = k === "email" ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) : k === "phone" ? v.replace(/\D/g, "").length >= 7 : !!v;
      f[k].setAttribute("aria-invalid", ok ? "false" : "true");
      if (!ok && !bad) bad = k;
    });
    if (bad) { error({ name: "Please enter your name.", phone: "Please enter your mobile number.", email: "Please enter your email address." }[bad]); f[bad].focus(); return; }
    run(S.token() ? book() : emailCode());
  });
  $("[data-book-details]").addEventListener("input", function (e) { if (e.target.getAttribute("aria-invalid") === "true") { e.target.setAttribute("aria-invalid", "false"); error(""); } keep(); });

  $("[data-book-code]").addEventListener("submit", function (e) {
    e.preventDefault();
    if (sending) return;
    var code = this.elements.code.value.trim();
    if (!/^\d{6}$/.test(code)) { error("Enter the 6-digit code."); this.elements.code.focus(); return; }
    if (st.codeFor === "phone") { run(book(code)); return; }
    var g = payload().guest;
    run(call("/api/storefront/customer/auth/verify", { body: { email: g.email, otp: code } }).then(function (r) {
      if (!r.access_token) throw { message: "That code is wrong or has expired." };
      if (r.customer && !r.customer.full_name) r.customer.full_name = g.name;
      S.save(r);
      return book();
    }));
  });
  $("[data-book-code]").elements.code.addEventListener("input", function () {
    this.value = this.value.replace(/\D/g, "").slice(0, 6);
    if (this.value.length === 6) this.form.requestSubmit();
  });
  $("[data-book-resend]").addEventListener("click", function () {
    this.disabled = true;
    if (st.codeFor === "phone") { st.key = newKey(); run(book()); return; }
    run(call("/api/storefront/customer/auth/resend-otp", { body: { email: payload().guest.email } }).then(function () { askCode("email", "We've sent a new code to " + payload().guest.email + "."); }));
  });

  function done(r) {
    var b = r.booking, waiting = b.status === "requested", contact = b.contact || {};
    show("done", waiting ? "We've got your request" : "Your table is booked");
    $("[data-book-done-wait]").hidden = !waiting;
    $("[data-book-done-ok]").hidden = waiting;
    $("[data-book-done-lead]").textContent = waiting ? (r.message || dlg.dataset.requestText) : "We've sent the details to " + (b.guest.email || "your email") + ". See you soon.";
    var rows = [["When", day(b.date, { weekday: "long", day: "numeric", month: "long" }) + ", " + clock(b.time)], ["People", String(b.party_size)], ["Where", b.branch.name + (b.branch.address ? ", " + b.branch.address : "")], ["Name", b.guest.name], ["Phone", b.guest.phone], ["Booking number", b.reference]];
    $("[data-book-done-list]").innerHTML = rows.filter(function (x) { return x[1]; }).map(function (x) { return "<div><dt>" + x[0] + "</dt><dd>" + esc(x[1]) + "</dd></div>"; }).join("");
    var manage = $("[data-book-done-manage]"), ring = $("[data-book-done-call]");
    manage.hidden = !r.manage_url;
    if (r.manage_url) manage.href = r.manage_url;
    ring.hidden = !contact.phone;
    if (contact.phone) { ring.href = "tel:" + contact.phone.replace(/[\s-]/g, ""); $("span", ring).textContent = "Call " + contact.phone; }
    try { sessionStorage.removeItem(draftKey); } catch (e) {}
  }

  /* ---- opening and closing ---- */
  function open(branchId, saved) {
    openedFrom = document.activeElement;
    Array.prototype.slice.call(document.querySelectorAll("dialog[open]")).forEach(function (d) { if (d !== dlg) d.close(); });
    if (!dlg.open) dlg.showModal();
    if (!saved) { st.time = ""; st.date = ""; st.started = Date.now(); show("pick"); } else fill(saved.details);
    note("Looking for tables…");
    var ready = cfg ? Promise.resolve(cfg) : call(api + "/config");
    ready.then(function (c) {
      cfg = c;
      if (!cfg.branches || !cfg.branches.length) { cfg = null; throw { message: "Online booking isn't available right now. Please call the restaurant." }; }
      var want = saved ? saved.st.branch : branchId || st.branch || dlg.dataset.branch;
      st.branch = cfg.branches.some(function (b) { return b.id === want; }) ? want : cfg.branches[0].id;
      var o = $("[data-book-other-date]"), last = new Date(cfg.today + "T12:00:00Z"), b = branch();
      o.min = cfg.today;
      last.setUTCDate(last.getUTCDate() + (b.max_days_ahead || 60));
      o.max = last.toISOString().slice(0, 10);
      if (saved) {
        var step = saved.st.step;
        Object.keys(saved.st).forEach(function (k) { st[k] = saved.st[k]; });
        drawBranches(); drawParty();
        if (st.time && (step === "details" || step === "code")) {
          show(step, step === "details" ? "Your details" : st.codeFor === "phone" ? "Check your messages" : "Check your email");
          if (step === "code") { codeText("Enter the code we sent you to book your table."); countDown(); }
          return;
        }
      }
      drawBranches(); drawParty(); show("pick");
      return loadDates();
    }).catch(function (e) { failed(e, function () { open(branchId, saved); }); });
  }
  function close() {
    if (sending) return;
    dlg.close();
    try { sessionStorage.removeItem(draftKey); } catch (e) {}
    clearInterval(ticker);
    if (openedFrom && openedFrom.isConnected) openedFrom.focus({ preventScroll: true });
  }
  all("[data-book-close]").forEach(function (b) { b.addEventListener("click", close); });
  dlg.addEventListener("cancel", function (e) { e.preventDefault(); close(); });
  dlg.addEventListener("click", function (e) {
    // A stray tap outside must not lose details somebody has typed.
    if (e.target === dlg && (st.step === "pick" || st.step === "done")) close();
  });
  $("[data-book-back]").addEventListener("click", function () {
    if (sending) return;
    if (st.step === "code") { show("details", "Your details"); return; }
    var t = st.time;
    show("pick");
    if (!dates.length) { loadDates().then(function () { loadTimes(t); }); } else loadTimes(t);
  });
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-open-booking]");
    if (!b || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    S = window.mhSession;
    open(b.dataset.branchId);
  });

  function start() {
    S = window.mhSession;
    var saved = S && draft();
    if (saved && (saved.st.step === "code" || saved.st.step === "details")) open(null, saved);
    else if (S && location.hash === "#book-a-table") open();
  }
  if (document.readyState === "complete") start(); else window.addEventListener("load", start);
})();
