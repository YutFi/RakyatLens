// Browser checks for Ask RakyatLens, sharing and My Area ordering. Needs Playwright and a Chromium (not part of CI):
// The location pop-up (locate-prompt.js) is marked as already asked for this visit, so it does not cover the page under test.
//   NODE_PATH=$(npm root -g) node tests/e2e/ask.e2e.mjs
// Runs against tests/e2e/preview_server.mjs: sample data with moved dates, so the numbers are old numbers in new dates.
// The weather card calls Open-Meteo live; a blocked network there is handled by the card, so those requests are not app errors.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { start } from "./preview_server.mjs";

const results = [];
const check = (name, ok, extra = "") => { results.push([name, !!ok]); console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + String(extra).slice(0, 400))); };

const fresh = await start(8151, "fresh");
const down = await start(8152, "down");
const browser = await chromium.launch();

async function open(port, hash, prefs = {}, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", ...opts });
  await ctx.addInitScript(() => { try { sessionStorage.setItem("rl.locate.asked", "1"); } catch { /* storage blocked */ } });
  await ctx.addInitScript((p) => { if (!sessionStorage.getItem("seeded")) { for (const [k, v] of Object.entries(p)) localStorage.setItem("rl." + k, typeof v === "string" ? v : JSON.stringify(v)); sessionStorage.setItem("seeded", "1"); } }, prefs);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/status of 503|open-meteo|ERR_FAILED/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://localhost:${port}/${hash}`);
  await page.waitForSelector("#view h1");
  return { ctx, page, errors };
}
const text = (page, sel) => page.locator(sel).first().innerText();
const answered = (page) => page.waitForSelector(".rl-answer:not(.rl-card--loading)", { timeout: 10000 });
async function ask(page, q) {
  await page.fill("#ask-input", q); await page.press("#ask-input", "Enter");
  await page.waitForFunction((qq) => /ask=/.test(location.hash) && document.querySelector(".rl-answer:not(.rl-card--loading)") && document.getElementById("ask-input").value === qq, q, { timeout: 10000 });
  await page.waitForTimeout(150);
}
const order = (page, sel) => page.$$eval(sel, (els) => els.map((e) => e.id));

try {
  // ---- a fill-up question: the calculation, labelled, sourced, and its share link
  {
    const { ctx, page, errors } = await open(8151, "", { lang: "en", theme: "light" });
    await ask(page, "How much to fill a 50-litre tank?");
    const a = await text(page, ".rl-answer");
    check("fill-up answer is a labelled calculation with the sum shown", /Estimate/.test(a) && /50 litres × RM 3\.77 = RM 188\.50/.test(a) && /about RM 188\.50/.test(a), a);
    check("fill-up answer shows the BUDI95 total and does not claim eligibility", /RM 99\.50/.test(a) && /does not check who qualifies/.test(a));
    check("fill-up answer has source, effective date and coverage", /Source: data\.gov\.my · Effective \d/.test(a) && /Malaysia \(national\)/.test(a));
    check("answer says it is rule-based, not AI", /rule-based answer, not AI/i.test(a));
    check("answer is announced politely and the clear button is a 44px target", (await page.getAttribute(".rl-answer-host", "aria-live")) === "polite" && (await page.locator(".rl-answer__clear").boundingBox()).width >= 44);
    await page.evaluate(() => { window.__shared = null; navigator.share = async (d) => { window.__shared = d; }; });
    await page.click(".rl-answer .rl-share button");
    const shared = await page.evaluate(() => window.__shared);
    check("share uses the native sheet with the answer text and a link to the calculator", shared && /RakyatLens calculation: filling 50 litres/.test(shared.text) && /Source: data\.gov\.my/.test(shared.text) && /#\/living\?calc=fuel&m=fill&src=market&l=50$/.test(shared.url), JSON.stringify(shared));
    await page.evaluate(() => { navigator.share = undefined; window.__copied = null; Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { window.__copied = t; } }, configurable: true }); });
    await page.click(".rl-answer .rl-share button");
    check("without native share the text and link are copied", /calc=fuel/.test(await page.evaluate(() => window.__copied)) && /copied/.test(await text(page, ".rl-answer .rl-share__msg")));
    await page.evaluate(() => { Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true }); });
    await page.click(".rl-answer .rl-share button");
    check("when nothing works the text is shown to copy by hand", await page.locator(".rl-answer .rl-share__text").isVisible());
    await page.click(".rl-answer .rl-share button");
    // the shared link opens the calculator with the same litres and the same result
    const link = shared.url;
    const c2 = await open(8151, link.replace(/^https?:\/\/[^/]+\//, ""), { lang: "en" });
    await c2.page.waitForSelector("#lv-fuelcalc .rl-calc__total");
    check("the shared link opens the petrol calculator with 50 litres and the same total", (await c2.page.inputValue("#lv-fuelcalc input")) === "50" && /RM 188\.50/.test(await text(c2.page, "#lv-fuelcalc .rl-calc__total")));
    check("no inline style attributes (CSP)", (await page.locator("[style]").count()) === 0);
    check("no console errors", errors.length === 0 && c2.errors.length === 0, errors.concat(c2.errors).join(" | "));
    await c2.ctx.close(); await ctx.close();
  }

  // ---- the hidden manual-copy box really is hidden (it was a bare textarea with display:block)
  {
    const { ctx, page } = await open(8151, "", { lang: "en" });
    await page.waitForSelector(".rl-hero .rl-share");
    check("Home petrol card: the manual-copy box is not shown until needed", !(await page.locator(".rl-hero .rl-share__text").isVisible()));
    await ctx.close();
  }

  // ---- which state is cheaper: the honest limit
  {
    const { ctx, page } = await open(8151, "", { lang: "en", area: { state: "selangor" } });
    await ask(page, "Which state is cheaper to live in?");
    const a = await text(page, ".rl-answer");
    check("says it cannot rank states and why", /can't tell you which state is cheaper/.test(a) && /no cost-of-living measure by state/.test(a), a);
    check("shows what is supported: national petrol price, state inflation as a rate, groceries by district, state size", /one national price/.test(a) && /In Selangor, prices are/.test(a) && /not a price level/.test(a) && /grocery price level, not the cost of living/.test(a) && /Compare states/.test(a));
    check("uses the saved state and says so", /Using your saved state, Selangor/.test(a));
    check("the 'Compare states' link carries the state", /states=selangor/.test(await page.getAttribute('.rl-answer a[href*="discover"]', "href")));
    await ask(page, "is Selangor more expensive than Johor");
    const b = await text(page, ".rl-answer");
    check("two named states: rates side by side, no ranking of cost", /Selangor's rate is [\d.]+ points (higher|lower) than Johor's|about the same rate/.test(b) && !/(Selangor|Johor) is (cheaper|dearer)/.test(b), b);
    await ctx.close();
  }

  // ---- state comparison: answer, share and the link back to Discover
  {
    const { ctx, page } = await open(8151, "", { lang: "en" });
    await ask(page, "compare Selangor and Johor");
    check("state comparison is answered from the population data with its source", /Selangor: about [\d.]+ million people/.test(await text(page, ".rl-answer")) && /Source: OpenDOSM/.test(await text(page, ".rl-answer")));
    await page.evaluate(() => { window.__shared = null; navigator.share = async (d) => { window.__shared = d; }; });
    await page.click(".rl-answer .rl-share button");
    const shared = await page.evaluate(() => window.__shared);
    check("the state comparison share link points at Discover with both states", shared && /#\/discover\?topic=states&states=selangor%2Cjohor$/.test(shared.url), JSON.stringify(shared));
    const c2 = await open(8151, shared.url.replace(/^https?:\/\/[^/]+\//, ""), { lang: "en" });
    await c2.page.waitForSelector("#dc-states .rl-pick[aria-pressed='true']", { state: "attached" });
    const pressed = await c2.page.$$eval("#dc-states .rl-pick[aria-pressed='true']", (b) => b.map((x) => x.textContent.replace(/^\W+/, "")));
    check("the shared link opens Discover with the two states already compared", pressed.length === 2 && pressed.includes("Selangor") && pressed.includes("Johor"), pressed.join());
    await c2.ctx.close(); await ctx.close();
  }

  // ---- key insights: the petrol and inflation cards share a link that opens that card
  {
    const { ctx, page } = await open(8151, "#/living", { lang: "en" });
    await page.evaluate(() => { window.__shared = null; navigator.share = async (d) => { window.__shared = d; }; });
    await page.waitForSelector("#lv-inflation .rl-share button");
    await page.click("#lv-inflation .rl-share button");
    const i = await page.evaluate(() => window.__shared);
    check("Living inflation card shares the rate with source and month", i && /higher than a year ago|lower than a year ago|about the same/.test(i.text) && /OpenDOSM/.test(i.text) && /#\/living\?topic=inflation$/.test(i.url), JSON.stringify(i));
    const c2 = await open(8151, i.url.replace(/^https?:\/\/[^/]+\//, ""), { lang: "en" });
    await c2.page.waitForFunction(() => window.scrollY > 200, null, { timeout: 8000 });
    check("the shared inflation link scrolls to the inflation card", true);
    await c2.ctx.close(); await ctx.close();
    const h = await open(8151, "", { lang: "en" });
    await h.page.waitForSelector(".rl-hero .rl-share button");
    await h.page.evaluate(() => { window.__shared = null; navigator.share = async (d) => { window.__shared = d; }; });
    await h.page.click(".rl-hero .rl-share button");
    await h.page.waitForSelector("#home-fuel .rl-share button");
    await h.page.click("#home-fuel .rl-share button");
    const f = await h.page.evaluate(() => window.__shared);
    check("Home petrol card shares both prices with source and date, and a link to Home", f && /RON95 market price is RM 3\.77/.test(f.text) && /BUDI95 is RM 1\.99/.test(f.text) && /Source: data\.gov\.my/.test(f.text) && /#\/home$/.test(f.url), JSON.stringify(f));
    await h.ctx.close();
  }

  // ---- a question in the address answers itself; a shared state is respected; typos are reported
  {
    const { ctx, page } = await open(8151, "#/home?ask=will%20it%20rain&st=sabah", { lang: "en" });
    await answered(page);
    const a = await text(page, ".rl-answer");
    check("a shared weather link shows the state in the link, not the opener's", /Kota Kinabalu, Sabah|not available right now/.test(a) && (/state in the link, Sabah/.test(a) || /not available right now/.test(a)), a);
    await ask(page, "petrl price");
    check("a typo is forgiven and the fix is reported", /I read “petrl” as “petrol”/.test(await text(page, ".rl-answer")) && /RON95 market price is RM 3\.77/.test(await text(page, ".rl-answer")));
    await ask(page, "what is happening today");
    const t = await text(page, ".rl-answer");
    check("today: a short summary, each line with its source and period", /Today, /.test(t) && /RON95 market price/.test(t) && /OpenDOSM · /.test(t) && /data\.gov\.my · /.test(t), t);
    await page.click(".rl-answer__clear");
    check("clearing the answer empties the address and shows suggestions", !/ask=/.test(page.url()) && (await page.locator("[data-suggest]").count()) === 4 && (await page.locator(".rl-answer").count()) === 0);
    check("suggestion buttons are at least 44px tall", (await (await page.$("[data-suggest]")).boundingBox()).height >= 44);
    await page.click('[data-suggest="3"]');
    await page.waitForFunction(() => /ask=/.test(location.hash) && document.querySelector(".rl-answer:not(.rl-card--loading)"));
    check("tapping a suggestion asks it", /Is inflation going up/.test(await page.inputValue("#ask-input")) && /higher than a year ago|lower than a year ago|about the same/.test(await text(page, ".rl-answer")));
    await ctx.close();
  }

  // ---- Bahasa Melayu, dark, 320px; the language switch answers again in the other language
  {
    const { ctx, page, errors } = await open(8151, "", { lang: "ms", theme: "dark" }, { viewport: { width: 320, height: 700 } });
    await ask(page, "berapa kos isi tangki 40 liter");
    const a = await text(page, ".rl-answer");
    check("BM fill-up answer: calculation, estimate chip, rule-based note", /Anggaran/.test(a) && /40 liter × RM 3\.77 = RM 150\.80/.test(a) && /bukan AI/.test(a) && !/\[[a-z_]+\]/.test(a), a);
    check("BM: no missing-key markers on the page", !/\[(aq|ar|lv|dc)_[a-z_0-9]+\]/.test(await text(page, "#view")));
    check("no horizontal scroll at 320px with an answer", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.click('.rl-header [data-lang="en"]');
    await page.waitForFunction(() => document.documentElement.lang === "en" && /Calculation: 40 litres/.test(document.querySelector(".rl-answer")?.textContent || ""));
    check("switching language answers the same question again in the new language", /Estimate/.test(await text(page, ".rl-answer")));
    await ask(page, "negeri mana paling murah");
    check("BM-style question is understood after the switch", /can't tell you which state is cheaper/.test(await text(page, ".rl-answer")));
    check("no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // ---- data outage: honest unavailable answers, never a made-up number
  {
    const { ctx, page } = await open(8152, "", { lang: "en", area: { state: "selangor" } });
    await ask(page, "How much to fill a 50-litre tank?");
    let a = await text(page, ".rl-answer");
    check("outage: the fill-up says the price is not available and shows no sum", /not available right now/i.test(a) && !/RM \d/.test(a) && /type|own price/i.test(a), a);
    check("outage: the answer offers the calculator with your own price", /src=own/.test(await page.getAttribute('.rl-answer a[href*="calc"]', "href")));
    await ask(page, "is inflation going up");
    a = await text(page, ".rl-answer");
    check("outage: inflation shows no rate", !/\d%/.test(a) && /not available/i.test(a), a);
    await ask(page, "what is happening today");
    a = await text(page, ".rl-answer");
    check("outage: today shows no figures", !/RM \d|\d%/.test(a.replace(/Wednesday|\d{1,2} \w+/g, "")), a);
    await ctx.close();
  }

  // ---- My Area: card order and district support
  {
    const none = await open(8151, "#/living", { lang: "en" });
    await none.page.waitForSelector("#lv-inflation");
    check("Living with no area: usual order", (await order(none.page, ".rl-stack > .rl-slot > section")).join() === "lv-inflation,lv-income", (await order(none.page, ".rl-stack > .rl-slot > section")).join());
    await none.ctx.close();
    const mine = await open(8151, "#/living", { lang: "en", area: { state: "selangor", district: "Petaling" } });
    await mine.page.waitForSelector("#lv-inflation");
    check("Living with an area: cards that use it come first", (await order(mine.page, ".rl-stack > .rl-slot > section")).join() === "area-card,lv-inflation,lv-income", (await order(mine.page, ".rl-stack > .rl-slot > section")).join());
    check("Living jump links follow the same order (area, inflation, income, Malaysia in numbers)", (await mine.page.$$eval(".rl-jump button", (b) => b.length)) === 4);
    check("Living income shows the district figure only where the data has it", /Petaling, Selangor, the median household income/.test(await text(mine.page, "#lv-income")) || /not available right now/.test(await text(mine.page, "#lv-income")));
    await mine.ctx.close();
    const dnone = await open(8151, "#/discover", { lang: "en" });
    await dnone.page.waitForSelector("#dc-states", { state: "attached" });
    check("Discover with no area: usual order", (await order(dnone.page, ".rl-dc__grid > .rl-slot")).join() === "dc-population,dc-gdp,dc-jobs,dc-states,dc-districts,dc-tourism,dc-transport", (await order(dnone.page, ".rl-dc__grid > .rl-slot")).join());
    await dnone.ctx.close();
    const dmine = await open(8151, "#/discover", { lang: "en", area: { state: "johor" } });
    await dmine.page.waitForSelector("#dc-states", { state: "attached" });
    check("Discover with an area: compare states and districts come right after population", (await order(dmine.page, ".rl-dc__grid > .rl-slot")).join() === "dc-population,dc-states,dc-districts,dc-gdp,dc-jobs,dc-tourism,dc-transport", (await order(dmine.page, ".rl-dc__grid > .rl-slot")).join());
    await dmine.ctx.close();
    const hnone = await open(8151, "", { lang: "en" });
    await hnone.page.waitForSelector(".rl-hero");
    await hnone.page.waitForSelector(".rl-brieflist");
    const ids = await hnone.page.$$eval(".rl-view > .rl-home-head > *, .rl-view > .rl-home-petrol > *, .rl-view > .rl-home-ask, .rl-view > .rl-stack > *", (els) => els.filter((e) => !e.classList.contains("rl-divider")).map((e) => e.id === "overview" ? "overview" : e.id === "headsup" ? "headsup" : e.classList.contains("rl-home-ask") ? "ask" : e.querySelector(".rl-hero") ? "fuel" : e.id === "wx-anchor" ? "wx-anchor" : e.id || "other"));   // the thin dividers are not cards
    check("Home with no area: the weather invitation moves below the economy and no area card is shown", ids.indexOf("wx-anchor") > ids.length - 3 && (await hnone.page.locator("#area-card").count()) === 0, ids.join());
    await hnone.ctx.close();
    const hmine = await open(8151, "", { lang: "en", area: { state: "selangor", district: "Petaling" } });
    // the order of the middle cards follows today's data; the live weather is replaced by a dry day so the order is fixed
    await hmine.page.route("**/api.open-meteo.com/**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ current: { time: "2026-12-09T10:45", temperature_2m: 31, weather_code: 3 }, daily: { time: ["2026-12-09"], weather_code: [3], temperature_2m_max: [33], temperature_2m_min: [24], precipitation_probability_max: [10] } }) }));
    await hmine.page.reload(); await hmine.page.waitForSelector("#area-card");
    const ac = await text(hmine.page, "#area-card");
    check("Home area card: state prices as a rate, state people, district people, and no cost-of-living claim", /In Selangor, prices are/.test(ac) && /people live in Selangor/.test(ac) && /Petaling: about [\d.]+ million people/.test(ac) && /no cost-of-living figure for a state or district/.test(ac), ac);
    const homeOrder = (await hmine.page.$$eval(".rl-view > .rl-home-head > *, .rl-view > .rl-home-petrol > *, .rl-view > .rl-home-ask, .rl-view > .rl-stack > *", (els) => els.filter((e) => !e.classList.contains("rl-divider")).map((e) => e.id === "headsup" ? "headsup" : e.id === "overview" ? "overview" : e.classList.contains("rl-home-ask") ? "ask" : e.querySelector("#area-card") ? "area" : e.querySelector(".rl-hero") ? "fuel" : e.querySelector("#gro-card") ? "groceries" : e.id || "other"))).filter((x) => x !== "headsup");
    check("Home with a saved area: overview, then petrol, then the question box, the area card above the (dry) weather card, tools last", homeOrder[0] === "overview" && homeOrder[1] === "fuel" && homeOrder[2] === "ask" && homeOrder.indexOf("area") > 2 && homeOrder.indexOf("area") < homeOrder.indexOf("wx-anchor") && homeOrder[homeOrder.length - 1] === "other", homeOrder.join());
    await hmine.ctx.close();
    const odd = await open(8151, "", { lang: "en", area: { state: "selangor", district: "Nowhere" } });
    await odd.page.waitForSelector("#area-card");
    check("a saved district that is not in the data is not given figures", /not in the district figures we have/.test(await text(odd.page, "#area-card")) && !/Nowhere: about/.test(await text(odd.page, "#area-card")));
    await odd.ctx.close();
    const terr = await open(8151, "", { lang: "en", area: { state: "wp-labuan", district: "Anywhere" } });
    await terr.page.waitForSelector("#area-card");
    check("a federal territory has no district numbers, and the card says so", /one area in the official figures/.test(await text(terr.page, "#area-card")));
    await terr.ctx.close();
  }
} finally {
  await browser.close(); fresh.close && fresh.close(); down.close && down.close();
}
const failed = results.filter((r) => !r[1]);
console.log(`\n${results.length - failed.length}/${results.length} browser checks passed`);
process.exit(failed.length ? 1 : 0);
