// Browser checks for the Living screen. Needs Playwright and a Chromium (not part of CI):
//   NODE_PATH=$(npm root -g) node tests/e2e/living.e2e.mjs
// Runs against tests/e2e/preview_server.mjs: sample data with moved dates, so the numbers are old numbers in new dates.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { start } from "./preview_server.mjs";

const results = [];
const check = (name, ok, extra = "") => { results.push([name, !!ok]); console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + extra)); };

const fresh = await start(8141, "fresh");
const down = await start(8142, "down");
const browser = await chromium.launch();

async function open(port, hash, prefs = {}, opts = {}, init = null) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", ...opts });
  await ctx.addInitScript((p) => { if (!sessionStorage.getItem("seeded")) { for (const [k, v] of Object.entries(p)) localStorage.setItem("rl." + k, typeof v === "string" ? v : JSON.stringify(v)); sessionStorage.setItem("seeded", "1"); } }, prefs);
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/status of 503/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://localhost:${port}/${hash}`);
  await page.waitForSelector("#view h1");
  return { ctx, page, errors };
}
const text = (page, sel) => page.locator(sel).first().innerText();
const loaded = (page) => page.waitForSelector("#lv-groceries .rl-sub, #lv-groceries .rl-empty", { timeout: 10000 });

try {
  // ---- English, light, with a state and district chosen
  {
    const { ctx, page, errors } = await open(8141, "#/living", { lang: "en", theme: "light", area: { state: "selangor", district: "Petaling" } });
    await loaded(page);
    await page.waitForSelector("#lv-pay .rl-fieldrow");
    const fuel = await text(page, "#lv-fuel");
    check("petrol card shows both prices, dated, sourced, and does not claim eligibility", /3\.77/.test(fuel) && /1\.99/.test(fuel) && /Effective \d/.test(fuel) && /Source: data\.gov\.my/.test(fuel) && /does not check/.test(fuel), fuel);
    check("petrol card has the three-part explanation", await page.locator("#lv-fuel details:has-text('Explain this')").count() === 1);
    await page.click("#lv-fuel details:has-text('Explain this') summary");
    const ex = await text(page, "#lv-fuel details:has-text('Explain this')");
    check("explain has what it means, why you might care, how it compares", /What it means/.test(ex) && /Why you might care/.test(ex) && /How it compares/.test(ex) && /Licence: CC BY 4\.0/.test(ex), ex);
    check("explain never says a person qualifies", !/you qualify for|you are eligible|you are entitled/i.test(ex) || /does not say whether you qualify/.test(ex));

    // fuel calculator
    const calc = await text(page, "#lv-fuelcalc");
    check("fuel calculator starts with a 50-litre example tank and the market price", /RM 188\.50/.test(calc) && /Market price RM 3\.77/.test(calc) && /You entered/.test(calc) && /Official figure/.test(calc) && /Estimate/.test(calc), calc);
    await page.fill("#lv-fuelcalc input[type=text] >> nth=0", "40");
    check("changing litres updates the result", /RM 150\.80/.test(await text(page, "#lv-fuelcalc .rl-calc__result")), await text(page, "#lv-fuelcalc .rl-calc__result"));
    await page.check('#lv-fuelcalc input[value="budi"]');
    const budi = await text(page, "#lv-fuelcalc .rl-calc__result");
    check("choosing BUDI95 uses its price and says nothing about eligibility", /RM 79\.60/.test(budi) && /BUDI95 price/.test(budi) && /not a statement about what you qualify for/.test(budi), budi);
    await page.check('#lv-fuelcalc input[value="own"]');
    check("own price: no result until a price is typed", /Enter a number/.test(await text(page, "#lv-fuelcalc .rl-calc__result")));
    await page.fill("#lv-fuelcalc input[placeholder='e.g. 2.05']", "2.05");
    const own = await text(page, "#lv-fuelcalc .rl-calc__result");
    check("own price is marked as entered by the person, not official", /RM 82\.00/.test(own) && /Price you entered/.test(own) && !/Official figure/.test(own) && !/Source: data\.gov\.my/.test(own), own);
    await page.fill("#lv-fuelcalc input[placeholder='e.g. 2.05']", "abc");
    check("nonsense input gives a prompt, not a number", /Enter a number/.test(await text(page, "#lv-fuelcalc .rl-calc__result")));
    await page.click('#lv-fuelcalc [data-mode="trip"]');
    await page.check('#lv-fuelcalc input[value="market"]');
    await page.fill("#lv-fuelcalc input[placeholder='e.g. 120']", "120");
    await page.fill("#lv-fuelcalc input[placeholder='e.g. 7']", "7");
    const trip = await text(page, "#lv-fuelcalc .rl-calc__result");
    check("trip: litres come from distance and the car's use, cost from the price", /RM 31\.67/.test(trip) && /8\.4 litres/.test(trip), trip);

    // inflation, income
    const cpi = await text(page, "#lv-inflation");
    check("inflation shows source, month, coverage, updated, and the state's rate as a rate", /Source: OpenDOSM/.test(cpi) && /Malaysia \(national\)/.test(cpi) && /Selangor \(state\)/.test(cpi) && /higher than a year ago/.test(cpi) && /Updated/.test(cpi), cpi);
    const inc = await text(page, "#lv-income");
    check("income shows national median and mean with the survey year, and the district figure with its caveat", /7,017/.test(inc) && /9,155/.test(inc) && /Survey year 2024/.test(inc) && /Petaling/.test(inc) && /10,688/.test(inc) && /year is not recorded/.test(inc), inc);

    // purchasing power
    const pay = await text(page, "#lv-pay");
    check("household purchasing power is labelled an estimate and shows both official inputs", /Estimate/.test(pay) && /Median household income, 2022 to 2024/.test(pay) && /Prices \(average of each year\)/.test(pay) && /Official figure/.test(pay), pay);
    await page.fill("#lv-pay input >> nth=0", "3000");
    await page.fill("#lv-pay input >> nth=1", "3600");
    const pr = await text(page, "#lv-pay .rl-calc__result");
    check("pay calculator separates official prices, what you entered and the estimate", /Official figure/.test(pr) && /You entered/.test(pr) && /Estimate/.test(pr) && /Pay needed to buy what your pay bought/.test(pr), pr);
    check("pay calculator caveat names the average-basket limit", /headline price index, which is an average/.test(pr));
    await page.fill("#lv-pay input >> nth=1", "2000");
    check("a pay cut reads as behind prices", /buys about [\d.]+% less/.test(await text(page, "#lv-pay .rl-calc__result")));

    // share: native sheet, else copy, else show the text
    await page.evaluate(() => { window.__shared = null; navigator.share = async (d) => { window.__shared = d; }; });
    await page.click("#lv-pay .rl-share button");
    const shared = await page.evaluate(() => window.__shared);
    check("share uses the native sheet with the result and a link without pay amounts", shared && /RakyatLens estimate/.test(shared.text) && /#\/living\?calc=pay$/.test(shared.url) && !/3000|2000|3,000/.test(shared.text + shared.url), JSON.stringify(shared));
    await page.evaluate(() => { navigator.share = undefined; window.__copied = null; Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { window.__copied = t; } }, configurable: true }); });
    await page.click("#lv-pay .rl-share button");
    check("without native share the result and link are copied", /RakyatLens estimate/.test(await page.evaluate(() => window.__copied)) && /Result and link copied/.test(await text(page, "#lv-pay .rl-share__msg")));
    await page.evaluate(() => { Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true }); });
    await page.click("#lv-pay .rl-share button");
    check("when nothing works the text is shown to copy by hand", await page.locator("#lv-pay .rl-share__text").isVisible());
    await page.click("#lv-fuelcalc .rl-share button");
    check("petrol result link carries its inputs", /calc=fuel/.test(await page.locator("#lv-fuelcalc .rl-share__text").inputValue()));

    // groceries
    const gro = await text(page, "#lv-groceries");
    check("groceries say the data has no per-shop date, show the data date, source and coverage", /no date for each shop/.test(gro) && /data up to \d/.test(gro) && /Source: PriceCatcher/.test(gro) && /national and by district/.test(gro), gro);
    check("basket change is labelled an estimate and the partial month is left out and said so", /fixed basket of 198/.test(gro) && /still being collected/.test(gro) && /Estimate/.test(gro));
    const allItems = await page.locator("#lv-item option").count();
    await page.fill("#lv-item-filter", "kailan");
    const kept = await page.locator("#lv-item option").count();
    check("item filter narrows the list", kept >= 1 && kept < allItems / 10, kept + " of " + allItems);
    const item = await text(page, "#lv-item-result");
    check("item shows its price with month, data date and the partial-month note", /RM \d+\.\d\d/.test(item) && /data up to/.test(item) && /still being collected/.test(item) && /higher than in|lower than in|Unchanged/.test(item), item);
    await page.fill("#lv-item-filter", "zzzz");
    check("a filter with no match says so instead of showing a price", /No item matches/.test(await text(page, "#lv-item-result")));
    await page.fill("#lv-item-filter", "");
    check("district defaults to the chosen district and shows items and shops covered", /Petaling/.test(await text(page, "#lv-groceries .rl-calc__result >> nth=1")) && /\d+ items, \d+ shops/.test(await text(page, "#lv-groceries")));
    const shops = await text(page, "#lv-groceries .rl-shops");
    check("shop list never says cheapest today, and says why", /below the district's middle basket/.test(shops) && /not today's cheapest/.test(await text(page, "#lv-groceries")), shops);
    await page.selectOption("#lv-place-b", "Johor Bahru");
    check("two-place comparison is about the grocery basket, not the cost of living", /grocery basket level in Petaling is about [\d.]+% (higher|lower) than in Johor Bahru/.test(await text(page, "#lv-groceries")));
    check("a thin district (one shop) is not offered", (await page.locator("#lv-place-a option[value='Ledang']").count()) === 0);
    check("screen states what it does not claim", /cheapest shop today/.test(await text(page, "#view")) && /cost of living/.test(await text(page, "#view")));
    check("no state ranking or cost-of-living score anywhere", !/cost of living index|rank(ing)? of states|cheapest state|most expensive state/i.test(await text(page, "#view").then((x) => x.replace(/a ranking of states by cost of living/, ""))));

    check("no inline style attributes (CSP)", (await page.locator("[style]").count()) === 0);
    check("exactly one h1", (await page.locator("h1").count()) === 1);
    check("every input and select has a label", await page.evaluate(() => [...document.querySelectorAll("#view input:not([type=radio]), #view select, #view textarea")].every((e) => e.labels && e.labels.length || e.getAttribute("aria-label"))));
    check("no horizontal scroll at 390px", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    check("tap targets are at least 44px", await page.evaluate(() => [...document.querySelectorAll("#view button, #view select, #view .rl-field, #view .rl-choice, #view summary")].every((e) => e.offsetParent === null || e.getBoundingClientRect().height >= 44)));
    check("no console errors on Living", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // ---- topic and calculator shortcuts from Home and the question box scroll to the right card
  {
    const { ctx, page, errors } = await open(8141, "#/living?calc=pay&q=is%20my%20pay%20keeping%20up", { lang: "en", theme: "light" });
    await loaded(page);
    await page.waitForFunction(() => document.getElementById("lv-pay").getBoundingClientRect().top < 200, null, { timeout: 5000 });
    check("calc=pay scrolls to the pay card and keeps the question", /You asked: “is my pay keeping up”/.test(await text(page, "#view")));
    check("without a chosen state the state and district lines are left out, with a prompt where useful", !/\(state\)/.test(await text(page, "#lv-inflation")) && /Choose a district/.test(await text(page, "#lv-income")) === false);
    await page.goto("http://localhost:8141/#/living?topic=groceries");
    await page.waitForFunction(() => document.getElementById("lv-groceries") && document.getElementById("lv-groceries").getBoundingClientRect().top < 250, null, { timeout: 8000 });
    check("topic=groceries scrolls to groceries", true);
    check("no console errors on shortcuts", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // ---- petrol calculator opened from a shared link
  {
    const { ctx, page } = await open(8141, "#/living?calc=fuel&m=fill&src=budi&l=30", { lang: "en" });
    await loaded(page);
    check("a shared petrol link restores litres and the price choice", /RM 59\.70/.test(await text(page, "#lv-fuelcalc .rl-calc__result")) && (await page.locator('#lv-fuelcalc input[value="budi"]').isChecked()));
    await ctx.close();
    const bad = await open(8141, "#/living?calc=fuel&l=abc&src=hack&own=-5", { lang: "en" });
    await loaded(bad.page);
    check("a tampered link falls back to safe defaults", /RM 188\.50/.test(await text(bad.page, "#lv-fuelcalc .rl-calc__result")));
    await bad.ctx.close();
  }

  // ---- Bahasa Melayu, dark
  {
    const { ctx, page, errors } = await open(8141, "#/living", { lang: "ms", theme: "dark", area: { state: "johor" } });
    await loaded(page);
    const all = await text(page, "#view");
    check("BM: headings and honesty text are in Bahasa Melayu, no missing-key markers", /Harga petrol/.test(all) && /Angka rasmi|Terangkan ini/.test(all) && /tiada tarikh bagi setiap kedai/.test(all) && !/\[[a-z_0-9]+\]/.test(all), all.slice(0, 400));
    check("BM: tab and title", (await text(page, '.rl-tabbar__item[data-route="living"]')) === "Harian" && /Harian/.test(await page.title()));
    check("BM: dark theme applied", (await page.getAttribute("html", "data-theme")) === "dark");
    check("BM: fuel calculator works", /RM 188\.50/.test(await text(page, "#lv-fuelcalc .rl-calc__result")));
    await page.click('.rl-header [data-lang="en"]');
    await page.waitForFunction(() => /Petrol prices/.test(document.getElementById("lv-fuel")?.textContent || ""));
    check("switching language re-renders Living in place", /Petrol prices/.test(await text(page, "#lv-fuel")));
    check("no console errors in BM dark", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // ---- Empty store: every card says so honestly, no numbers, calculators still work with typed prices
  {
    const { ctx, page, errors } = await open(8142, "#/living", { lang: "en", area: { state: "selangor", district: "Petaling" } });
    await page.waitForFunction(() => document.querySelectorAll("#view .rl-empty").length >= 5, null, { timeout: 10000 });
    const all = await text(page, "#view");
    check("empty data: each card shows the 'not available' box with a reason", (await page.locator("#view .rl-empty").count()) >= 5 && /has not been collected yet/.test(all));
    check("empty data: no price, rate or income number is shown", !/RM 3\.77|1\.99|7,017|% higher than a year ago|fixed basket of/.test(all), all.slice(0, 600));
    check("empty data: petrol calculator falls back to a typed price", /type a price per litre yourself/.test(await text(page, "#lv-fuelcalc")) && (await page.locator('#lv-fuelcalc input[value="market"]').isDisabled()) && (await page.locator('#lv-fuelcalc input[value="own"]').isChecked()));
    await page.fill("#lv-fuelcalc input[placeholder='e.g. 2.05']", "2.05");
    check("empty data: typed price still gives an estimate", /RM 102\.50/.test(await text(page, "#lv-fuelcalc .rl-calc__result")));
    check("empty data: Try again is offered", (await page.locator("#view .rl-empty button").count()) >= 1);
    check("no console errors when data is down", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
} finally {
  await browser.close(); fresh.close(); down.close();
}
const failed = results.filter(([, ok]) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} browser checks passed`);
process.exit(failed ? 1 : 0);
