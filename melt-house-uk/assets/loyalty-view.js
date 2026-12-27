/* The loyalty page: one drawing used by the website theme and by the
 * platform's own /rewards page. It only turns data into HTML; the page that
 * uses it loads the data and handles the buttons (data-lv="..."). */
(function () {
  "use strict";
  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function num(n) { return Number(n || 0).toLocaleString(); }
  function pts(n) { return num(n) + (Number(n) === 1 ? " point" : " points"); }
  function day(s) {
    var d = new Date(s);
    return isNaN(d) ? "" : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
  }
  function img(u) {
    u = String(u || "").trim();
    return /^https:\/\//i.test(u) || (/^http:\/\//i.test(u) && location.protocol === "http:") || /^\/[^/\\]/.test(u) ? u : "";
  }
  // Pictures from the media library come in several widths (go-back internal/imgurl).
  function sized(u, want) {
    var m = /^(.*\/accounts\/[0-9a-f-]{36}\/[a-z0-9_-]+\/[0-9a-f-]{36}_([1-9]\d*)x[1-9]\d*a?)\.webp$/.exec(u || "");
    var w = m && [160, 320, 480, 640, 960, 1280, 1600, 1920].filter(function (n) { return n >= want && n < Number(m[2]); })[0];
    return w ? m[1] + "_w" + w + ".webp" : u;
  }
  var PATHS = {
    star: '<path d="m12 3 2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.9l-5.4 2.9 1.1-6.1L3.2 9.4l6.1-.8L12 3Z"/>',
    tag: '<path d="M3 11V4a1 1 0 0 1 1-1h7l9.6 9.6a1.4 1.4 0 0 1 0 2l-6 6a1.4 1.4 0 0 1-2 0L3 11Z"/><circle cx="7.5" cy="7.5" r="1.2"/>',
    dish: '<path d="M4 3v6a3 3 0 0 0 6 0V3M7 12v9M7 3v5M17 21v-7M17 14c-2 0-3-1.5-3-5.5S15.5 3 17 3v11Z"/>',
    gift: '<path d="M4 11h16v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9ZM3 7h18v4H3V7ZM12 7v14M12 7S10.5 3 8.3 3a2 2 0 0 0 0 4H12Zm0 0s1.5-4 3.7-4a2 2 0 0 1 0 4H12Z"/>',
    cake: '<path d="M4 21h16M5 21v-7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v7M5 16c1.2 1.2 2.3 1.2 3.5 0s2.3-1.2 3.5 0 2.3 1.2 3.5 0 2.3-1.2 3.5 0M12 12V8M12 5.5v-1"/>',
    bag: '<path d="M6 8h12l1 12H5L6 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>'
  };
  function icon(name) {
    return '<svg class="lv-i" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + PATHS[name] + "</svg>";
  }
  function bar(share, label) {
    var pct = Math.max(0, Math.min(100, Math.round(share * 100)));
    return '<div class="lv-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '" aria-label="' + esc(label) + '"><span data-lv-w="' + pct + '"></span></div>';
  }

  function points(o) { return o.program.kind === "points"; }
  function rate(o) { return Number(o.program.redeem && o.program.redeem.point_value_per_100) || 0; }
  // What points are worth as money off (rounded down, as at checkout).
  function worth(o, n) { return Math.floor(Number(n || 0) * rate(o) + 1e-6) / 100; }
  function reserved(o) {
    var sum = 0;
    (o.items || []).forEach(function (it) { sum += (Number((o.reserved || {})[it.id]) || 0) * it.reward_price; });
    return sum;
  }
  function count(o) {
    var n = 0;
    (o.items || []).forEach(function (it) { n += Number((o.reserved || {})[it.id]) || 0; });
    return n;
  }

  function hero(o) {
    var p = o.program, me = o.me, b = me.balance || {}, h = '<section class="lv-hero" aria-label="Your balance">';
    h += '<div class="lv-hero__top"><span>' + esc(p.name || "Rewards") + "</span>" + (me.tier && me.tier.name ? '<span class="lv-badge">' + icon("star") + esc(me.tier.name) + "</span>" : "") + "</div>";
    if (me.stamps) {
      var per = Number(me.stamps.per_reward) || 1, got = Number(me.stamps.collected) % per, dots = "";
      for (var i = 0; i < per && i < 20; i++) dots += '<span class="lv-stamp' + (i < got ? " is-on" : "") + '">' + (i < got ? icon("check") : i + 1) + "</span>";
      return h + '<div class="lv-stamps" role="img" aria-label="' + got + " of " + per + ' stamps">' + dots + '</div><p class="lv-hero__note">' +
        (me.stamps.rewards_ready ? "<strong>" + num(me.stamps.rewards_ready) + " free item" + (me.stamps.rewards_ready > 1 ? "s" : "") + " ready.</strong> Use it at checkout." : num(per - got) + " more to a free one.") + "</p></section>";
    }
    var have = Number(b.available) || 0;
    h += '<div class="lv-hero__main"><div><p class="lv-hero__label">' + (points(o) ? "Your points" : "Your credit") + '</p><p class="lv-hero__num" data-testid="rw-balance">' + (points(o) ? num(have) : esc(b.display || "0")) + "</p>";
    if (points(o) && rate(o) > 0) h += '<p class="lv-worth">' + (have > 0 ? "Worth " + esc(o.money(worth(o, have))) + " off an order" : "100 points = " + esc(o.money(rate(o))) + " off") + "</p>";
    h += "</div>" + goal(o, have) + "</div>";
    var notes = [];
    if (b.pending > 0) notes.push(icon("clock") + "<span>" + esc(b.pending_display || pts(b.pending)) + " more on the way from recent orders</span>");
    if (me.expiring_soon) notes.push(icon("clock") + "<span>" + esc(me.expiring_soon.display) + " expire on " + esc(day(me.expiring_soon.expires_at)) + "</span>");
    if (notes.length) h += '<ul class="lv-hero__notes"><li>' + notes.join("</li><li>") + "</li></ul>";
    return h + "</section>";
  }

  // The next thing to look forward to: a dish, or a higher level.
  function goal(o, have) {
    var next = null, can = 0;
    (o.items || []).forEach(function (it) {
      if (it.reward_price <= have) can++;
      else if (!next || it.reward_price < next.reward_price) next = it;
    });
    if (points(o) && can) return '<div class="lv-goal"><p><strong>' + (can === 1 ? "1 dish is" : can + " dishes are") + ' ready for you</strong></p><a class="lv-goal__link" href="#lv-dishes">Choose a free dish</a></div>';
    if (points(o) && next) return '<div class="lv-goal"><p><strong>' + esc(pts(next.reward_price - have)) + "</strong> to go for " + esc(next.name) + "</p>" + bar(have / next.reward_price, "Progress to " + next.name) + "</div>";
    var t = o.me.next_tier;
    if (t) return '<div class="lv-goal"><p>Spend <strong>' + esc(o.money(t.remaining)) + "</strong> more to reach " + esc(t.name) + "</p>" + bar(t.progress || 0, "Progress to " + t.name) + "</div>";
    return "";
  }

  function ways(o) {
    var p = o.program, cards = [], cap = Number(p.redeem && p.redeem.max_percent_of_order) || 100;
    var capText = cap < 100 ? " Up to " + cap + "% of an order." : "";
    if (points(o) && rate(o) > 0) cards.push(["tag", "Money off your order", "100 points take " + esc(o.money(rate(o))) + " off. Tick “Use my points” at checkout." + capText]);
    if (points(o) && (o.items || []).length) cards.push(["dish", "A dish for free", "Choose a dish below. It goes in your order and you pay with points instead of money."]);
    if (p.kind === "cashback") cards.push(["tag", "Money off your order", "Your credit works like cash. Tick “Use my rewards” at checkout." + capText]);
    if (p.kind === "stamps") cards.push(["dish", "A free item", "Collect " + num(p.redeem.stamps_per_reward) + " stamps, then get one free at checkout."]);
    if (!cards.length) return "";
    return '<section class="lv-sec"><h2>' + (cards.length > 1 ? "Two ways to use your points" : "How to use " + (points(o) ? "your points" : "it")) + '</h2><div class="lv-ways">' + cards.map(function (c) {
      return '<div class="lv-way"><span class="lv-ico">' + icon(c[0]) + "</span><div><h3>" + c[1] + "</h3><p>" + c[2] + "</p></div></div>";
    }).join("") + "</div>" + (cards.length > 1 ? '<p class="lv-fine">It’s one balance: points you spend on a dish are no longer there for money off.</p>' : "") + "</section>";
  }

  function dishes(o) {
    if (!points(o)) return "";
    if (o.itemsFailed) return '<section class="lv-sec" id="lv-dishes"><h2>Dishes for points</h2><p class="lv-note is-bad">We couldn’t load the dishes. <button type="button" class="lv-link" data-lv="retry">Try again</button></p></section>';
    var items = o.items || [];
    if (!items.length) return "";
    var member = !!(o.me && o.me.member), left = member ? (Number(o.me.balance.available) || 0) - reserved(o) : 0;
    var shown = o.showAll ? items : items.slice(0, 8);
    var h = '<section class="lv-sec" id="lv-dishes"><h2>Dishes for points</h2><div class="lv-dishes">' + shown.map(function (it) {
      var src = img(it.image_url), mine = Number((o.reserved || {})[it.id]) || 0, short = it.reward_price - left;
      var c = '<article class="lv-dish' + (mine ? " is-in" : "") + '"><div class="lv-dish__img">' + (src ? '<img src="' + esc(sized(src, 480)) + '" alt="" loading="lazy">' : icon("dish")) + '<span class="lv-pill">' + esc(pts(it.reward_price)) + '</span></div><div class="lv-dish__body"><h3>' + esc(it.name) + "</h3>";
      if (Number(it.price) > 0) c += '<p class="lv-dish__was">Instead of ' + esc(o.money(it.price)) + "</p>";
      if (!member) return c + "</div></article>";
      if (mine) c += '<div class="lv-step"><button type="button" data-lv="less" data-id="' + esc(it.id) + '" aria-label="Take ' + esc(it.name) + ' out of your order">' + icon("minus") + "</button><span>" + num(mine) + " in your order</span>" +
        '<button type="button" data-lv="add" data-id="' + esc(it.id) + '"' + (short > 0 ? " disabled" : "") + ' aria-label="Add another ' + esc(it.name) + '">' + icon("plus") + "</button></div>";
      else if (short > 0) c += bar(left / it.reward_price, "Progress to " + it.name) + '<p class="lv-dish__short">' + esc(pts(short)) + " to go</p>";
      else c += '<button type="button" class="lv-btn" data-lv="add" data-id="' + esc(it.id) + '">' + (it.needs_options ? "Choose options" : "Add to my order") + "</button>";
      return c + "</div></article>";
    }).join("") + "</div>";
    if (shown.length < items.length) h += '<button type="button" class="lv-btn lv-btn--ghost" data-lv="all">Show all ' + num(items.length) + " dishes</button>";
    return h + "</section>";
  }

  function earn(o) {
    var p = o.program, rows = [];
    if (points(o)) rows.push(["bag", "Order your favourites", "Each dish shows how many points it gives. They arrive once your order is complete" + (p.available_after_days ? ", ready after " + p.available_after_days + (p.available_after_days === 1 ? " day" : " days") : "") + "."]);
    if (p.kind === "cashback") rows.push(["bag", "Order as usual", "You get " + num(p.earn.cashback_percent) + "% of what you spend back as credit" + (p.available_after_days ? ", ready after " + p.available_after_days + " days" : "") + "."]);
    if (p.kind === "stamps") rows.push(["bag", "Order as usual", "You collect a stamp when your order is complete."]);
    if (p.signup_bonus && p.signup_bonus.amount > 0 && !(o.me && o.me.member)) rows.push(["gift", "Join", "Get " + esc(p.signup_bonus.display) + " as a welcome."]);
    if (p.birthday_reward && p.birthday_reward.amount > 0) rows.push(["cake", "Your birthday", "We add " + esc(p.birthday_reward.display) + " to your balance."]);
    return '<section class="lv-sec"><h2>How you earn</h2><ul class="lv-earn">' + rows.map(function (r) {
      return '<li><span class="lv-ico">' + icon(r[0]) + "</span><div><h3>" + r[1] + "</h3><p>" + r[2] + "</p></div></li>";
    }).join("") + "</ul>" + (p.expiry_inactivity_days ? '<p class="lv-fine">Your balance stays as long as you order at least once every ' + Math.max(1, Math.round(p.expiry_inactivity_days / 30)) + " months.</p>" : "") + (p.terms ? '<p class="lv-fine">' + esc(p.terms) + "</p>" : "") + "</section>";
  }

  function tiers(o) {
    var list = o.program.tiers || [];
    if (!list.length) return "";
    var mine = o.me && o.me.tier && o.me.tier.name;
    return '<section class="lv-sec"><h2>Levels</h2><ol class="lv-tiers">' + list.map(function (t) {
      return "<li" + (t.name === mine ? ' class="is-on" aria-current="true"' : "") + "><strong>" + esc(t.name) + "</strong><span>" + (Number(t.multiplier) > 1 ? num(t.multiplier) + "× " + (points(o) ? "points" : "rewards") : "Standard " + (points(o) ? "points" : "rewards")) + "</span><small>" +
        (Number(t.min_spend) > 0 ? "Spend " + esc(o.money(t.min_spend)) + " in 12 months" : "From the start") + "</small></li>";
    }).join("") + "</ol></section>";
  }

  function history(o) {
    if (!o.history) return "";
    var h = '<section class="lv-sec"><h2>Activity</h2>';
    if (!o.history.length) return h + '<p class="lv-note">Nothing yet. Your first order starts it off.</p></section>';
    h += '<ol class="lv-log" data-testid="rw-history">' + o.history.map(function (e) {
      var up = Number(e.amount) >= 0;
      return '<li><span class="lv-ico' + (up ? "" : " is-out") + '">' + icon(up ? "plus" : "minus") + "</span><div><strong>" + esc(e.label) + "</strong><small>" + esc(day(e.created_at)) + (e.pending ? " · ready " + esc(day(e.available_at)) : "") + "</small></div><b" + (up ? ' class="is-up"' : "") + ">" + esc(e.display) + "</b></li>";
    }).join("") + "</ol>";
    if (o.more) h += '<button type="button" class="lv-btn lv-btn--ghost" data-lv="more">Show older</button>';
    return h + "</section>";
  }

  function welcome(o) {
    var p = o.program, bonus = p.signup_bonus && p.signup_bonus.amount > 0;
    return '<section class="lv-hero lv-hero--join"><div class="lv-hero__top"><span>' + esc(p.name || "Rewards") + "</span></div><h2>" + (bonus ? "Join and get " + esc(p.signup_bonus.display) : p.kind === "stamps" ? "Collect stamps, eat for free" : "Get something back on every order") + "</h2><p>" +
      (points(o) ? "Earn points when you order. Use them for money off or a free dish." : esc(p.headline || "")) + " It’s free.</p>" + (o.signedIn ? o.joinForm || '<button type="button" class="lv-btn lv-btn--light" data-lv="join">Join for free</button>' : '<button type="button" class="lv-btn lv-btn--light" data-lv="signin">Sign in or join</button>') + "</section>";
  }

  function html(o) {
    var member = o.me && o.me.member, n = count(o), h = '<div class="lv">';
    if (o.note) h += '<p class="lv-note' + (o.bad ? " is-bad" : " is-good") + '" role="status">' + esc(o.note) + "</p>";
    h += (member ? hero(o) : welcome(o)) + (o.extra || "");
    if (member) h += ways(o) + dishes(o) + history(o) + tiers(o) + earn(o);
    else h += earn(o) + ways(o) + dishes(o) + tiers(o);
    if (n) h += '<div class="lv-go" role="status"><span><strong>' + (n === 1 ? "1 dish" : n + " dishes") + "</strong> for " + esc(pts(reserved(o))) + '</span><a class="lv-btn lv-btn--light" href="' + esc(o.checkoutUrl || "/checkout") + '">Checkout</a></div>';
    return h + "</div>";
  }

  // Widths are set from script: a strict page does not allow style="".
  function paint(root) {
    root.querySelectorAll("[data-lv-w]").forEach(function (el) { el.style.width = el.getAttribute("data-lv-w") + "%"; });
  }

  // Dishes the customer wants to pay for with points. The checkout reads the
  // same key; the server decides what they really cost.
  function store(accountId) {
    var key = "rs:" + accountId + ":reward_dishes";
    return {
      key: key,
      read: function () {
        try { var v = JSON.parse(localStorage.getItem(key) || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch (e) { return {}; }
      },
      set: function (id, n) {
        var v = this.read();
        if (n > 0) v[id] = n; else delete v[id];
        try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {}
      }
    };
  }

  window.LoyaltyView = { html: html, paint: paint, store: store, points: pts, worth: worth };
})();
