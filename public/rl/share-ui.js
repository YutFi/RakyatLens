/* One share button for everything that can be shared (an answer, the petrol card, the inflation card): the phone's own share
 * sheet where there is one, otherwise copy the text and link, otherwise show them so they can be copied by hand.
 * The link always opens the screen and state the person was looking at (a hash route; see router.js). */
import { t } from "./i18n.js";
import { h, icon } from "./ui.js";
import { shareResult } from "./share.js";

/* Full address for a hash route on this page. */
export const absoluteLink = (hash) => location.origin + location.pathname + hash;

/* getPayload() -> { title, text, url }, read when the button is pressed so it reflects what is on screen then. */
export function shareBar(getPayload, { labelKey = "aq_share", env = globalThis } = {}) {
  const msg = h("p", { class: "rl-stat__source rl-share__msg", role: "status" });
  const manual = h("textarea", { class: "rl-share__text", readonly: true, rows: "3", "aria-label": t("aq_share_manual"), hidden: true });
  const btn = h("button", { class: "rl-btn rl-btn--secondary rl-btn--small", type: "button", onclick: async () => {
    const p = getPayload();
    const res = await shareResult(p, env);
    manual.hidden = true;
    if (res === "copied") msg.textContent = t("aq_share_copied");
    else if (res === "shared") msg.textContent = t("aq_share_shared");
    else if (res === "failed") { msg.textContent = t("aq_share_failed"); manual.value = p.text + "\n" + p.url; manual.hidden = false; manual.focus(); manual.select(); }
    else msg.textContent = "";
  } }, icon("share-2"), t(labelKey));
  return h("div", { class: "rl-share" }, btn, msg, manual);
}
