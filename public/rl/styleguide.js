/* Style guide behaviour: theme, language and "simple look" controls. External file because the CSP blocks inline scripts.
 * This is also the reference for how the real app should wire the same three controls (Stage 3). */
(function () {
  "use strict";
  var root = document.documentElement;
  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode: keep going */ } }
  };

  var STRINGS = {
    en: {
      tagline: "Malaysia, Made Useful.", lang_label: "Language / Bahasa", theme_label: "Theme", theme_auto: "Auto", theme_light: "Light", theme_dark: "Dark",
      simple: "Simple look", guide: "Style guide", colour: "Colour", type: "Type", brand: "Logo", cards: "Cards and a number", status: "Data status",
      buttons: "Buttons and inputs", feedback: "Loading and offline", motion: "Motion", nav: "Tab bar",
      hero_title: "Petrol today", hero_plain: "RON95 is RM 3.42 a litre at the pump without subsidy. Eligible drivers pay RM 1.99 under BUDI95.",
      pill_a: "RON95 market", pill_b: "BUDI95: RM 1.99", source: "Source: data.gov.my fuel price dataset. Week of 3 Dec 2026. Malaysia.", demo_note: "Sample text only. Real numbers come from the data in Stage 3.",
      s_live: "Live", s_latest: "Latest", s_historical: "Historical", s_estimate: "Estimate", s_warning: "Official warning", s_unavailable: "Not available",
      b_primary: "Calculate", b_secondary: "Share", b_quiet: "How is this worked out?", ask: "Ask about Malaysia...", ask_label: "Ask a question",
      offline: "You are offline. Showing saved data from 9:14 am.", motion_note: "Cards rise in one after another. Turn on reduced motion in your system settings and they simply appear.",
      replay: "Replay", card_n: "Card", tab_home: "Home", tab_living: "Living", tab_discover: "Discover", tab_settings: "Settings",
      glass_note: "Frosted glass is used for the header and tab bar only. Switch it off with Simple look, or it turns off by itself if your device asks for less transparency."
    },
    ms: {
      tagline: "Malaysia, Lebih Berguna.", lang_label: "Language / Bahasa", theme_label: "Tema", theme_auto: "Auto", theme_light: "Cerah", theme_dark: "Gelap",
      simple: "Paparan ringkas", guide: "Panduan gaya", colour: "Warna", type: "Teks", brand: "Logo", cards: "Kad dan satu nombor", status: "Status data",
      buttons: "Butang dan input", feedback: "Memuatkan dan luar talian", motion: "Gerakan", nav: "Bar tab",
      hero_title: "Petrol hari ini", hero_plain: "RON95 ialah RM 3.42 seliter di pam tanpa subsidi. Pemandu yang layak membayar RM 1.99 di bawah BUDI95.",
      pill_a: "RON95 pasaran", pill_b: "BUDI95: RM 1.99", source: "Sumber: set data harga minyak data.gov.my. Minggu 3 Dis 2026. Malaysia.", demo_note: "Teks contoh sahaja. Nombor sebenar datang daripada data pada Peringkat 3.",
      s_live: "Langsung", s_latest: "Terkini", s_historical: "Sejarah", s_estimate: "Anggaran", s_warning: "Amaran rasmi", s_unavailable: "Tiada data",
      b_primary: "Kira", b_secondary: "Kongsi", b_quiet: "Bagaimana ini dikira?", ask: "Tanya tentang Malaysia...", ask_label: "Tanya soalan",
      offline: "Anda di luar talian. Memaparkan data tersimpan pada 9:14 pagi.", motion_note: "Kad muncul satu demi satu. Hidupkan gerakan terhad dalam tetapan sistem dan kad terus dipaparkan.",
      replay: "Main semula", card_n: "Kad", tab_home: "Utama", tab_living: "Harian", tab_discover: "Teroka", tab_settings: "Tetapan",
      glass_note: "Kaca beku hanya digunakan untuk pengepala dan bar tab. Matikan dengan Paparan ringkas, atau ia mati sendiri jika peranti anda meminta kurang lut sinar."
    }
  };

  function setLang(code) {
    if (!STRINGS[code]) code = "en";
    root.lang = code === "ms" ? "ms" : "en";
    var nodes = document.querySelectorAll("[data-i18n]");
    for (var i = 0; i < nodes.length; i++) {
      var key = nodes[i].getAttribute("data-i18n");
      // A missing key is a bug, not a silent fallback: show the key so it is noticed in review.
      nodes[i].textContent = STRINGS[code][key] !== undefined ? STRINGS[code][key] : "[" + key + "]";
    }
    var ph = document.querySelectorAll("[data-i18n-placeholder]");
    for (var j = 0; j < ph.length; j++) ph[j].placeholder = STRINGS[code][ph[j].getAttribute("data-i18n-placeholder")];
    var btns = document.querySelectorAll("[data-lang]");
    for (var k = 0; k < btns.length; k++) btns[k].setAttribute("aria-pressed", String(btns[k].getAttribute("data-lang") === code));
    store.set("rl.lang", code);
  }

  function setTheme(mode) {
    if (mode === "light" || mode === "dark") root.setAttribute("data-theme", mode); else root.removeAttribute("data-theme");
    var btns = document.querySelectorAll("[data-theme-btn]");
    for (var i = 0; i < btns.length; i++) btns[i].setAttribute("aria-pressed", String(btns[i].getAttribute("data-theme-btn") === (mode || "auto")));
    store.set("rl.theme", mode || "auto");
  }

  function setGlass(on) {
    if (on) root.removeAttribute("data-glass"); else root.setAttribute("data-glass", "off");
    var b = document.getElementById("glass-toggle");
    if (b) b.setAttribute("aria-pressed", String(!on));
    store.set("rl.glass", on ? "on" : "off");
  }

  function replay() {
    var cards = document.querySelectorAll(".rl-rise");
    for (var i = 0; i < cards.length; i++) { cards[i].style.animation = "none"; void cards[i].offsetWidth; cards[i].style.animation = ""; }
  }

  document.addEventListener("click", function (e) {
    var t = e.target.closest("button");
    if (!t) return;
    if (t.hasAttribute("data-lang")) setLang(t.getAttribute("data-lang"));
    else if (t.hasAttribute("data-theme-btn")) setTheme(t.getAttribute("data-theme-btn") === "auto" ? null : t.getAttribute("data-theme-btn"));
    else if (t.id === "glass-toggle") setGlass(t.getAttribute("aria-pressed") === "true");
    else if (t.id === "replay") replay();
  });

  var savedLang = store.get("rl.lang") || ((navigator.language || "en").slice(0, 2) === "ms" ? "ms" : "en");
  setLang(savedLang);
  var th = store.get("rl.theme");
  setTheme(th === "light" || th === "dark" ? th : null);
  setGlass(store.get("rl.glass") !== "off");
})();
