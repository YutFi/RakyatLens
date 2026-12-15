/* The animated picture on the Home weather card. It follows the weather the card already shows (the Open-Meteo weather code and the
 * local hour), so nothing new is fetched. Drawn as inline SVG; the motion is plain CSS (transform and opacity only, see app.css) and
 * is switched off for anyone who asked their device for reduced motion. The picture is decoration: the words next to it say the
 * same thing, so it is hidden from screen readers. */
const NS = "http://www.w3.org/2000/svg";

/* weather code (WMO) + local hour -> which scene. Unknown codes get the plain cloud, never a made-up condition. */
const SCENES = [
  [[0], "clear"], [[1, 2], "partly"], [[3], "cloudy"], [[45, 48], "fog"],
  [[51, 53, 55, 56, 57], "drizzle"], [[61, 63, 65, 66, 67, 80, 81, 82], "rain"], [[95, 96, 99], "storm"],
];
export function sceneFor(code, time) {
  let kind = "cloudy";
  for (const [codes, k] of SCENES) if (codes.includes(code)) { kind = k; break; }
  const m = typeof time === "string" ? /T(\d{2}):/.exec(time) : null;
  const hour = m ? Number(m[1]) : 12;
  return { kind, night: hour < 6 || hour >= 19 };
}

function el(tag, attrs, ...kids) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v != null) e.setAttribute(k, String(v));
  for (const k of kids.flat()) if (k) e.append(k);
  return e;
}

const CLOUD_PATH = "M34 78 H88 a15 15 0 0 0 2-29.8 A24 24 0 0 0 44 44 a17 17 0 0 0 -10 34 z";

/* a cloud drifting slowly side to side; `at` moves it, the inner group does the drifting so the two never fight over transform */
function cloud(at, cls, scale = 1) {
  return el("g", { transform: "translate(" + at[0] + " " + at[1] + ") scale(" + scale + ")" },
    el("g", { class: "rl-ws__cloud " + cls }, el("path", { d: CLOUD_PATH, class: "rl-ws__cloudshape" })));
}

function sun(cx, cy, scale) {
  const rays = [];
  for (let i = 0; i < 8; i++) rays.push(el("line", { x1: 0, y1: -27, x2: 0, y2: -35, transform: "rotate(" + i * 45 + ")", class: "rl-ws__ray" }));
  return el("g", { transform: "translate(" + cx + " " + cy + ") scale(" + scale + ")" },
    el("circle", { r: 24, class: "rl-ws__glow" }),
    el("g", { class: "rl-ws__rays" }, rays),
    el("circle", { r: 17, class: "rl-ws__sun" }));
}

function moon(cx, cy, scale) {
  return el("g", { transform: "translate(" + cx + " " + cy + ") scale(" + scale + ")" },
    el("g", { class: "rl-ws__moonbob" },
      el("path", { d: "M8 -26 A26 26 0 1 0 26 8 A20 20 0 0 1 8 -26 z", class: "rl-ws__moon" })),
    el("circle", { cx: 26, cy: -22, r: 2.2, class: "rl-ws__star rl-ws__star--a" }),
    el("circle", { cx: 36, cy: -6, r: 1.6, class: "rl-ws__star rl-ws__star--b" }));
}

function drops(n, x0, step, y, cls) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const x = x0 + i * step;
    out.push(el("line", { x1: x, y1: y, x2: x - 3, y2: y + 9, class: "rl-ws__drop " + cls }));
  }
  return out;
}

export function weatherScene(code, time) {
  const { kind, night } = sceneFor(code, time);
  const body = [];
  const sky = (cx, cy, s) => (night ? moon(cx, cy, s) : sun(cx, cy, s));
  if (kind === "clear") body.push(sky(60, 52, 1.25));
  else if (kind === "partly") body.push(sky(44, 38, 0.95), cloud([14, 4], "rl-ws__cloud--a"));
  else if (kind === "cloudy") body.push(cloud([-12, -6], "rl-ws__cloud--b", 0.8), cloud([6, 6], "rl-ws__cloud--a"));
  else if (kind === "fog") {
    body.push(cloud([4, -12], "rl-ws__cloud--a", 0.9));
    [0, 1, 2].forEach((i) => body.push(el("line", { x1: 26 + i * 6, y1: 76 + i * 9, x2: 94 - i * 6, y2: 76 + i * 9, class: "rl-ws__mist rl-ws__mist--" + (i % 2 ? "b" : "a") })));
  } else if (kind === "drizzle") body.push(cloud([4, -10], "rl-ws__cloud--a"), ...drops(4, 46, 11, 74, "rl-ws__drop--light"));
  else if (kind === "rain") body.push(cloud([4, -10], "rl-ws__cloud--a"), ...drops(6, 40, 9, 74, "rl-ws__drop--heavy"));
  else body.push(
    cloud([4, -10], "rl-ws__cloud--a rl-ws__cloud--dark"),
    ...drops(3, 42, 16, 74, "rl-ws__drop--heavy"),
    el("g", { class: "rl-ws__bolt" }, el("polygon", { points: "60,58 48,80 57,80 53,96 70,72 60,72 67,58", class: "rl-ws__boltshape" })));
  return el("svg", { class: "rl-ws rl-ws--" + kind + (night ? " rl-ws--night" : ""), viewBox: "10 6 100 100", "aria-hidden": "true", focusable: "false", "data-scene": kind }, body);
}
