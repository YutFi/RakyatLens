// LOCAL PREVIEW ONLY. Serves public/ the way Cloudflare would, but with the five data files (slow, series, geo, prices, tourism)
// built from the August 2026 cold-start copies with their dates moved to "now" so every card shows its normal state.
// The numbers are therefore OLD numbers wearing new dates. Never deploy anything produced by this, and never use it
// to check a real figure. mode "down" answers 503 data_unavailable instead, to see the honest empty states.
//   node tests/e2e/preview_server.mjs 8123 [fresh|down]
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../public");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png",
  ".json": "application/json", ".webmanifest": "application/manifest+json" };
const day = (d) => d.toISOString().slice(0, 10);
const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8"));

function rebased() {
  const today = new Date();
  const slow = read("slow.json"), series = read("series.json"), geo = read("geo.json"), prices = read("prices.json");
  const thu = new Date(today); thu.setUTCDate(thu.getUTCDate() - 6);
  const prev = new Date(thu); prev.setUTCDate(prev.getUTCDate() - 7);
  slow.generated = series.generated = geo.generated = day(today);
  slow.fuel.latest = { ...slow.fuel.latest, date: day(thu) };
  slow.fuel.prev = { ...slow.fuel.prev, date: day(prev) };
  const soon = new Date(today); soon.setUTCDate(soon.getUTCDate() + 3);
  slow.holidays = [[day(soon), "Sample Holiday", 0, ["*"]]];
  const cpi = series.economy.cpi.find((c) => c.name === "headline");
  const last = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 2, 1));
  // the whole headline series, shifted so its newest month is two months ago (the pay calculator and the household check read years of it)
  cpi.pts = cpi.pts.slice(-240).map((p, i, a) => [day(new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth() - (a.length - 1 - i), 1))), p[1]]);
  series.economy.states.forEach((s2) => { s2.pts = s2.pts.map((p, i, a) => [day(new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth() - (a.length - 1 - i), 1))), p[1]]); });
  series.economy.lfs = series.economy.lfs.slice(-40).map((r, i) => [day(new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth() - (39 - i), 1))), ...r.slice(1)]);
  // groceries: the 13 months end with this month (still being collected), data up to yesterday
  const yest = new Date(today); yest.setUTCDate(yest.getUTCDate() - 1);
  prices.generated = day(today); prices.asOf = day(yest);
  prices.months = prices.months.map((_, i, a) => { const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - (a.length - 1 - i), 1)); return day(d).slice(0, 7); });
  prices.partial = prices.months[prices.months.length - 1];
  // Discover: GDP quarter about 4 months old, monthly vehicle registrations ending last month, tourism two months back.
  const q0 = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 4, 1)); q0.setUTCMonth(q0.getUTCMonth() - (q0.getUTCMonth() % 3));
  series.economy.gdp = series.economy.gdp.slice(-20).map((r, i) => [day(new Date(Date.UTC(q0.getUTCFullYear(), q0.getUTCMonth() - 3 * (19 - i), 1))), r[1]]);
  const n = series.mobility.months.length;
  series.mobility.months = series.mobility.months.map((_, i) => day(new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1 - (n - 1 - i), 1))));
  const tourism = read("tourism.json");
  const tm = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 2, 1));
  tourism.generated = day(today); tourism.asOf = { year: tm.getUTCFullYear(), month: tm.getUTCMonth() + 1, label: "sample" };
  // Heads-up strip: the Worker's slim flood and air-quality payloads, stamped a few minutes ago. Sample readings, not real ones.
  const stamp = new Date(Date.now() - 5 * 60000).toISOString();
  const flood = { updated: stamp, at_risk: 3, states: [{ state: "Selangor", count: 2 }, { state: "Kelantan", count: 1 }], stations: [
    { id: "1", name: "Sample Bridge", lat: 3.1, lon: 101.6, district: "Klang", state: "Selangor", river: "Sg. Sample", basin: "x", type: "x", level: 5, dangerLevel: 4.5, margin: -0.5, status: "Danger", trend: "Rising", ts: Date.now() },
    { id: "2", name: "Sample Weir", lat: 3.2, lon: 101.7, district: "Gombak", state: "Selangor", river: "Sg. Other", basin: "x", type: "x", level: 3, dangerLevel: 4, margin: 1, status: "Alert", trend: "Rising", ts: Date.now() },
    { id: "3", name: "Sample Gauge", lat: 6, lon: 102, district: "Kota Bharu", state: "Kelantan", river: "Sg. Third", basin: "x", type: "x", level: 4, dangerLevel: 4.2, margin: 0.2, status: "Warning", trend: "Steady", ts: Date.now() }] };
  const aqi = { updated: stamp, reading_time: null, stations: [{ name: "Kuching", aqi: 160, pm25: "57.5", time: null }, { name: "Shah Alam", aqi: 42, pm25: "9.0", time: null }, { name: "Johor Bahru", aqi: 70, pm25: "20", time: null }] };
  return { slow, series, geo, prices, tourism, flood, aqi };
}

export function start(port = 8123, mode = "fresh") {
  const data = rebased();
  const server = http.createServer((req, res) => {
    let p = new URL(req.url, "http://x").pathname;
    const m = /^\/(slow|series|geo|prices|tourism)\.json$/.exec(p) || (/^\/api\/(flood|aqi)$/.test(p) ? [p, p.slice(5)] : null);
    if (m) {
      if (mode === "down") { res.writeHead(503, { "content-type": "application/json" }); return res.end(JSON.stringify({ error: "data_unavailable", reason: "no_data_yet" })); }
      res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify(data[m[1]]));
    }
    if (p === "/explorer") p = "/explorer.html";
    if (p.endsWith("/")) p += "index.html";
    let f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(ROOT, "index.html");   // single-page fallback
    res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2]) || 8123, mode = process.argv[3] || "fresh";
  start(port, mode).then(() => console.log(`preview on http://localhost:${port}/ (${mode}) - sample data with moved dates, NOT real figures`));
}
