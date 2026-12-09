/* Preferences, kept in this browser only (localStorage, "rl." prefix). No account, nothing is sent anywhere.
 * Keys: rl.lang ("en"|"ms"), rl.theme ("auto"|"light"|"dark"), rl.glass ("on"|"off"), rl.area (JSON),
 * and rl.saved.* (the last good copy of a figure, used only when the network fails, always labelled). */
import { stateById } from "./areas.js";

const PREFIX = "rl.";

export function memoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    key: (i) => Array.from(m.keys())[i] ?? null,
    get length() { return m.size; },
  };
}

function browserStorage() {
  try {
    const s = globalThis.localStorage;
    s.setItem("rl.probe", "1"); s.removeItem("rl.probe");
    return s;
  } catch { return memoryStorage(); }   // private mode or blocked storage: keep working, just do not remember
}

export function createStore(storage = browserStorage(), nav = globalThis.navigator) {
  const subs = new Map();
  const read = (k) => { try { return storage.getItem(PREFIX + k); } catch { return null; } };
  const write = (k, v) => { try { storage.setItem(PREFIX + k, v); } catch { /* quota or private mode */ } };
  const emit = (ev, v) => (subs.get(ev) || []).forEach((fn) => { try { fn(v); } catch { /* a bad listener must not break the others */ } });

  const store = {
    on(ev, fn) { subs.set(ev, [...(subs.get(ev) || []), fn]); },
    get(k) { return read(k); },
    set(k, v) { write(k, v); },
    remove(k) { try { storage.removeItem(PREFIX + k); } catch { /* ignore */ } },

    getLang() {
      const v = read("lang");
      if (v === "en" || v === "ms") return v;
      return String((nav && nav.language) || "en").slice(0, 2).toLowerCase() === "ms" ? "ms" : "en";
    },
    setLang(l) { const v = l === "ms" ? "ms" : "en"; write("lang", v); emit("lang", v); },

    getTheme() { const v = read("theme"); return v === "light" || v === "dark" ? v : "auto"; },
    setTheme(m) { const v = m === "light" || m === "dark" ? m : "auto"; write("theme", v); emit("theme", v); },

    getGlass() { return read("glass") !== "off"; },
    setGlass(on) { write("glass", on ? "on" : "off"); emit("glass", !!on); },

    /* My area: { state: id, district: name|null } or null. Anything unknown is dropped. */
    getArea() {
      try {
        const a = JSON.parse(read("area") || "null");
        if (a && stateById(a.state)) return { state: a.state, district: typeof a.district === "string" && a.district ? a.district : null };
      } catch { /* corrupt value: treat as not set */ }
      return null;
    },
    setArea(a) {
      if (!a || !stateById(a.state)) { store.remove("area"); emit("area", null); return; }
      const v = { state: a.state, district: a.district || null };
      write("area", JSON.stringify(v));
      emit("area", v);
    },

    /* Everything this app saved in this browser. */
    clearAll() {
      const doomed = [];
      try { for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k && k.startsWith(PREFIX)) doomed.push(k); } } catch { /* ignore */ }
      doomed.forEach((k) => { try { storage.removeItem(k); } catch { /* ignore */ } });
      emit("lang", store.getLang()); emit("theme", "auto"); emit("glass", true); emit("area", null);
    },
    keys() {
      const out = [];
      try { for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k && k.startsWith(PREFIX)) out.push(k); } } catch { /* ignore */ }
      return out;
    },
  };
  return store;
}
