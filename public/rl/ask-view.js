/* The Ask box on Home and the answer card under it. Rule-based, and it says so. See ask.js (reading the question) and
 * ask-answer.js (building the answer from the data layer). An answer stays in the address (#/home?ask=...) so a refresh, a
 * language change or a shared link shows the same question answered again with the data of that moment. */
import { t } from "./i18n.js";
import { h, icon, chip, sourceLine, unavailableBox, skeleton } from "./ui.js";
import { parseQuestion, SUGGESTIONS } from "./ask.js";
import { buildAnswer } from "./ask-answer.js";
import { stateById } from "./areas.js";
import { buildHash } from "./router.js";
import { shareBar, absoluteLink } from "./share-ui.js";

const suggestion = (n) => t("aq_sug_" + n);

function renderAnswer(a, ask, retry) {
  const head = h("div", { class: "rl-card__head" },
    h("h2", { class: "rl-card__title", id: "ask-answer-title", tabindex: "-1" }, icon("lightbulb"), t("aq_title")),
    a.status ? chip(a.status) : null,
    h("button", { class: "rl-answer__clear", type: "button", "aria-label": t("aq_clear"), onclick: ask.clear }, icon("x")));
  const kids = [head];
  if (a.corrections && a.corrections.length) {
    kids.push(h("p", { class: "rl-stat__source" }, a.corrections.slice(0, 3).map((c) => t("aq_fixed", { from: c.from, to: c.to })).join(" ")));
  }
  if (a.unavailable) {
    kids.push(unavailableBox(a.unavailable.titleKey, a.unavailable.reason, retry));
  } else {
    kids.push(h("p", { class: "rl-answer__head" }, a.headline));
  }
  if (a.lines.length) {
    kids.push(h("ul", { class: "rl-answer__lines" }, a.lines.map((l) => h("li", {}, l.text, l.src ? h("span", { class: "rl-stat__source rl-answer__src" }, l.src) : null))));
  }
  for (const s of a.sources) kids.push(sourceLine(s.r, { period: s.period, coverage: s.coverage }));
  for (const n of a.notes) kids.push(h("p", { class: "rl-stat__source" }, n));
  kids.push(h("p", { class: "rl-stat__source" }, t("aq_rule_note")));
  if (a.actions.length) {
    kids.push(h("div", { class: "rl-answer__actions" }, a.actions.map((x) => h("a", { class: "rl-btn rl-btn--secondary rl-btn--small", href: x.hash }, icon(x.icon), x.label))));
  }
  if (a.share) kids.push(shareBar(() => ({ title: t("aq_share_title"), text: a.share.text, url: absoluteLink(a.share.hash) })));
  if (a.didYouMean) {
    kids.push(h("p", { class: "rl-answer__head" }, t("aq_dym", { text: a.didYouMean.text })),
      h("div", { class: "rl-answer__actions" }, h("button", { class: "rl-btn rl-btn--secondary rl-btn--small", type: "button",
        "data-dym": a.didYouMean.text, onclick: () => ask.run(a.didYouMean.text) }, icon("search"), a.didYouMean.text)));
  }
  if (a.suggest) kids.push(suggestions(ask, "aq_try", SUGGESTIONS));
  return h("section", { class: "rl-card rl-answer rl-rise", "aria-labelledby": "ask-answer-title" }, kids);
}

function suggestions(ask, titleKey, list) {
  return h("div", { class: "rl-suggest" },
    h("p", { class: "rl-suggest__title" }, t(titleKey)),
    h("div", { class: "rl-suggest__list" }, list.map((n) => h("button", { class: "rl-btn rl-btn--secondary rl-btn--small", type: "button", "data-suggest": n,
      onclick: () => ask.run(suggestion(n)) }, suggestion(n)))));
}

/* Builds the form and the answer area. `ctx` is the screen context (store, data, params, alive). Returns { form, answer, run }.
 * The caller puts `form` and `answer` on the page and, when the address already holds a question, the question is answered. */
export function createAsk(ctx) {
  const msg = h("p", { class: "rl-ask__msg", role: "status" });
  const input = h("input", { id: "ask-input", type: "search", enterkeyhint: "search", autocomplete: "off", autocapitalize: "off",
    spellcheck: "false", maxlength: "120", placeholder: t("ask_placeholder") });
  const host = h("div", { class: "rl-answer-host", "aria-live": "polite" });
  let token = 0;

  const ask = { run, clear };

  async function run(question) {
    const q = String(question || "").trim().slice(0, 120);
    input.value = q;
    if (!q) { msg.textContent = t("ask_empty"); return; }
    msg.textContent = "";
    const my = ++token;
    const parsed = parseQuestion(q);
    let area = ctx.store.getArea();
    const linked = ctx.params && ctx.params.ask === q && stateById(ctx.params.st) ? ctx.params.st : null;
    if (linked) { area = { state: linked, district: null }; parsed.linkState = linked; }     // a shared link carries its own state
    host.replaceChildren(h("section", { class: "rl-card rl-card--loading", "aria-busy": "true" },
      h("h2", { class: "rl-card__title" }, icon("lightbulb"), t("aq_thinking")), skeleton("rl-skeleton--lg"), skeleton("rl-skeleton--md")));
    const a = await buildAnswer(parsed, { data: ctx.data, area });
    if (my !== token || !ctx.alive()) return;
    const retry = () => { ctx.data.forget(); run(q); };
    host.replaceChildren(renderAnswer(a, ask, retry));
    try { history.replaceState(null, "", buildHash("home", { ask: q, st: linked })); } catch { /* address bar not writable: fine */ }
  }

  function clear() {
    token++;
    host.replaceChildren(suggestions(ask, "aq_try", SUGGESTIONS.slice(0, 4)));
    msg.textContent = "";
    input.value = "";
    try { history.replaceState(null, "", buildHash("home")); } catch { /* fine */ }
    input.focus();
  }

  const form = h("form", { class: "rl-ask", role: "search", onsubmit: (e) => { e.preventDefault(); run(input.value); } },
    h("label", { class: "rl-sr-only", for: "ask-input" }, t("ask_label")),
    h("div", { class: "rl-field" }, icon("search"), input,
      h("button", { class: "rl-ask__go", type: "submit", "aria-label": t("ask_go") }, icon("chevron-right"))),
    h("p", { class: "rl-stat__source" }, t("ask_note")), msg);

  const start = ctx.params && ctx.params.ask ? String(ctx.params.ask) : "";
  if (start) run(start); else host.append(suggestions(ask, "aq_try", SUGGESTIONS.slice(0, 4)));
  return { form, answer: host, run };
}
