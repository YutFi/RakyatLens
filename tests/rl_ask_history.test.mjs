// Ask RakyatLens: history comparisons ("petrol last two weeks", "inflation over the last year") and the "did you mean" and
// related-page help when nothing matched. Exact numbers come from small made-up series, so every expected figure is worked out by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { parsePeriod, parseQuestion, didYouMean, relatedTopics } from "../public/rl/ask.js";
import { fuelHistory, inflationHistory } from "../public/rl/ask-history.js";
import { buildAnswer } from "../public/rl/ask-answer.js";
import { setLang } from "../public/rl/i18n.js";

const intent = (q) => parseQuestion(q).intent;
const day = (s) => new Date(Date.UTC(...s.split("-").map((x, i) => (i === 1 ? Number(x) - 1 : Number(x))))).toISOString().slice(0, 10);

// eight weekly RON95 rows, 2 Jul to 20 Aug 2026 (a Thursday grid, like the collector's)
const WEEKS = [3.80, 3.82, 3.82, 3.90, 3.88, 3.92, 3.92, 3.95];
const ROWS = WEEKS.map((ron95, i) => ({ date: new Date(Date.UTC(2026, 6, 2) + i * 7 * 864e5).toISOString().slice(0, 10), ron95 }));
const LAST = ROWS[ROWS.length - 1].date;   // 2026-08-20

/* ---------------------------------------------------------------- periods */

test("periods: English and Bahasa Melayu forms, and a bare 'today' is not a period", () => {
  assert.deepEqual(parsePeriod("petrol last two weeks"), { n: 2, unit: "week", days: 14 });
  assert.deepEqual(parsePeriod("petrol 3 months ago"), { n: 3, unit: "month", days: 90 });
  assert.deepEqual(parsePeriod("inflation over the last year"), { n: 1, unit: "year", days: 365 });
  assert.deepEqual(parsePeriod("a week ago"), { n: 1, unit: "week", days: 7 });
  assert.deepEqual(parsePeriod("petrol fortnight"), { n: 2, unit: "week", days: 14 });
  assert.deepEqual(parsePeriod("petrol 2 minggu lepas"), { n: 2, unit: "week", days: 14 });
  assert.deepEqual(parsePeriod("dua belas bulan lepas"), { n: 12, unit: "month", days: 360 });
  assert.deepEqual(parsePeriod("seminggu lepas"), { n: 1, unit: "week", days: 7 });
  assert.deepEqual(parsePeriod("setahun lepas"), { n: 1, unit: "year", days: 365 });
  assert.equal(parsePeriod("harga minyak hari ini"), null, "'hari ini' is today, not a day back");
  assert.equal(parsePeriod("minggu ini"), null);
  assert.equal(parsePeriod("how much is petrol"), null);
});

/* ---------------------------------------------------------------- routing */

test("routing: history questions reach the comparison, everything else keeps its old answer", () => {
  assert.equal(intent("petrol last two weeks"), "fuel_history");
  assert.equal(intent("petrol 2 minggu lepas"), "fuel_history");
  assert.equal(intent("is petrol going up?"), "fuel_history");
  assert.equal(parseQuestion("is petrol going up?").history.days, 28, "no period named: the last four weeks, and the answer says so");
  assert.equal(parseQuestion("is petrol going up?").history.assumed, true);
  assert.equal(intent("inflation over the last year"), "inflation_history");
  assert.equal(intent("inflation last 3 months"), "inflation_history");
  // unchanged behaviour
  assert.equal(intent("Is inflation going up?"), "inflation", "trend words alone keep today's inflation answer");
  assert.equal(intent("harga minyak hari ini"), "fuel");
  assert.equal(intent("how much to fill 40 litres last month"), "fuel_fill", "litres win over a period");
  assert.equal(intent("petrol price"), "fuel");
  assert.equal(intent("is my pay keeping up with prices"), "pay_check");
});

/* ---------------------------------------------------------------- the sums */

test("petrol: the change, the steps, the highest and lowest, over a two-week window", () => {
  const h = fuelHistory(ROWS, 14, LAST);
  assert.equal(h.from.date, "2026-08-06"); assert.equal(h.from.ron95, 3.92);
  assert.equal(h.to.date, LAST); assert.equal(h.to.ron95, 3.95);
  assert.equal(h.change, 0.03); assert.equal(h.pct, 0.8);
  assert.equal(h.steps, 2); assert.equal(h.up, 1); assert.equal(h.down, 0); assert.equal(h.same, 1);
  assert.equal(h.max.ron95, 3.95); assert.equal(h.min.ron95, 3.92);
  assert.equal(h.trend, "up");
  assert.equal(h.clipped, false);
});

test("petrol: a mixed period is called mixed, not up; no price far enough back gives null", () => {
  const h = fuelHistory(ROWS, 28, LAST);
  assert.equal(h.up, 2); assert.equal(h.down, 1); assert.equal(h.same, 1); assert.equal(h.trend, "up", "up more weeks than down, and ended higher");
  const down = fuelHistory([{ date: "2026-08-06", ron95: 4.0 }, { date: "2026-08-13", ron95: 3.9 }, { date: "2026-08-20", ron95: 3.8 }], 14, "2026-08-20");
  assert.equal(down.trend, "down"); assert.equal(down.change, -0.2);
  // ended higher overall, but it fell in more weeks than it rose: not called up
  const mixed = fuelHistory([{ date: "2026-08-06", ron95: 3.8 }, { date: "2026-08-13", ron95: 3.7 }, { date: "2026-08-20", ron95: 3.6 }, { date: "2026-08-27", ron95: 3.85 }], 21, "2026-08-27");
  assert.equal(mixed.change, 0.05); assert.equal(mixed.up, 1); assert.equal(mixed.down, 2); assert.equal(mixed.trend, "mixed");
  // ended lower with more falls than rises
  const zig = fuelHistory([{ date: "2026-08-06", ron95: 4.0 }, { date: "2026-08-13", ron95: 3.9 }, { date: "2026-08-20", ron95: 4.0 }, { date: "2026-08-27", ron95: 3.9 }], 21, "2026-08-27");
  assert.equal(zig.trend, "down");
  assert.equal(fuelHistory(ROWS, 400, LAST).clipped, true, "further back than we keep: starts at the oldest week");
  assert.equal(fuelHistory([{ date: LAST, ron95: 3.95 }], 14, LAST), null, "one price is not a comparison");
  assert.equal(fuelHistory([], 14, LAST), null);
});

test("petrol: a year back clips to the oldest week kept, and says so", () => {
  const h = fuelHistory(ROWS, 364, LAST);
  assert.equal(h.clipped, true); assert.equal(h.from.date, "2026-07-02");
});

test("inflation: the yearly rate now against the rate at the start, counted month by month", () => {
  // a flat 100 index a year earlier, then steady growth: the yearly rate rises by about 0.1 point a month
  const idx = {};
  for (let m = 0; m < 24; m++) {
    const y = 2025 + Math.floor((5 + m) / 12), mm = ((5 + m) % 12) + 1;
    idx[`${y}-${String(mm).padStart(2, "0")}`] = 100 + m * (m < 12 ? 0.5 : 0.8);
  }
  const last = Object.keys(idx).sort().at(-1);
  const h = inflationHistory(idx, last, 3);
  assert.equal(h.to, last); assert.equal(h.steps, 3);
  assert.ok(h.toRate > h.fromRate, "rate went up");
  assert.equal(h.trend, "up");
  assert.equal(inflationHistory(idx, last, 200), null, "not enough months behind it");
  assert.equal(inflationHistory({}, "2026-08", 3), null);
  assert.equal(inflationHistory(idx, "2026-8", 3), null, "a bad month is refused");
});

/* ---------------------------------------------------------------- the answers (fake data layer, same figures as the sums) */

const fakeData = (over = {}) => ({
  fuelDetail: async () => ({ id: "fuel", status: "live", value: { date: LAST, ron95: 3.95, budi95: null, change: 0.03, prevDate: "2026-08-13", yearAgo: null, history: ROWS }, meta: {} }),
  cpiDetail: async () => ({ id: "cpi", status: "latest", value: { month: "2026-06-01", pct: 1.9, index: 110, idx: {}, months: [], annual: {}, avg10: null }, meta: {} }),
  ...over,
});
const run = (q, data = fakeData()) => buildAnswer(parseQuestion(q), { data, area: null, now: () => new Date("2026-08-21T03:00:00Z") });

test("answer: petrol last two weeks states only the computed figures, sourced, and says it is not a forecast", async () => {
  setLang("en");
  const a = await run("petrol last two weeks");
  assert.equal(a.intent, "fuel_history"); assert.equal(a.kind, "estimate"); assert.equal(a.status, "estimate");
  assert.equal(a.headline, "RON95 petrol went up RM 0.03 (0.8%) over the last 2 weeks.");
  assert.match(a.lines[0].text, /On 20 Aug 2026 the RON95 price was RM 3\.95\. On 6 Aug 2026 it was RM 3\.92\./);
  assert.match(a.lines[1].text, /Of the 2 weekly steps, 1 rose, 0 fell and 1 were unchanged/);
  assert.ok(a.notes.some((n) => /not a forecast/.test(n)));
  assert.ok(a.sources.length === 1 && a.sources[0].r.id === "fuel");
  assert.ok(a.share && a.share.text.includes("RON95 petrol went up"));
});

test("answer: 'is petrol going up' says it used four weeks, and the trend line is rule-based", async () => {
  setLang("en");
  const a = await run("is petrol going up?");
  assert.match(a.headline, /over the last 4 weeks/);
  assert.ok(a.notes.some((n) => /You did not name a period, so I used the last 4 weeks/.test(n)));
  assert.match(a.lines[3].text, /trend is up/);
});

test("answer: no petrol price far enough back is a limit answer, with no number", async () => {
  setLang("en");
  const a = await run("petrol last year", fakeData({ fuelDetail: async () => ({ id: "fuel", status: "live", value: { date: LAST, ron95: 3.95, history: [{ date: "2026-08-20", ron95: 3.95 }] }, meta: {} }) }));
  assert.equal(a.kind, "limit");
  assert.match(a.headline, /do not have a RON95 price far enough back/);
  assert.equal(a.lines.length, 0);
});

test("answer: inflation over the last three months uses the yearly rate of each month, with its months named", async () => {
  setLang("en");
  const idx = {};
  const mon = ["2025-12", "2026-01", "2026-02", "2026-03"];
  // a year earlier: 100 each month; this year: 101, 102, 103, 104 => rates 1, 2, 3, 4 per cent
  for (let i = 0; i < 4; i++) { idx[mon[i]] = 100 + i; idx[`${Number(mon[i].slice(0, 4)) - 1}${mon[i].slice(4)}`] = 100; }
  for (let i = 0; i < 4; i++) idx[mon[i]] = 101 + i;
  const data = fakeData({ cpiDetail: async () => ({ id: "cpi", status: "latest", value: { month: "2026-03-01", pct: 4, idx, months: [], annual: {}, avg10: null }, meta: {} }) });
  const a = await run("inflation last 3 months", data);
  assert.equal(a.intent, "inflation_history"); assert.equal(a.kind, "estimate");
  assert.equal(a.headline, "The yearly inflation rate rose over the last 3 months: from 1.0% in Dec 2025 to 4.0% in Mar 2026.");
  assert.ok(a.notes.some((n) => /once a month/.test(n)));
});

test("answer: Bahasa Melayu copy for a history answer, with no English left in the headline", async () => {
  setLang("ms");
  try {
    const a = await run("petrol 2 minggu lepas");
    assert.match(a.headline, /^Petrol RON95 naik RM 0\.03 \(0\.8%\) dalam 2 minggu lepas\.$/);
    assert.ok(a.notes.some((n) => /bukan ramalan/.test(n)));
  } finally { setLang("en"); }
});

/* ---------------------------------------------------------------- did you mean, related pages */

test("did you mean: a clear misspelling is offered as the fixed question; a word with no close match is not", () => {
  assert.equal(didYouMean("hujn"), "hujan");
  assert.equal(didYouMean("gdpp"), "gdp");
  assert.equal(didYouMean("pertol"), null, "matched directly by the reader already");
  assert.equal(didYouMean("grocries price"), null, "the reader already fixes this one");
  assert.equal(didYouMean("xyz price"), null, "'price' must not become 'rice'");
  assert.equal(didYouMean("asdf qwerty"), null);
  assert.equal(didYouMean("sewa rumah"), null, "'rumah' must not become 'upah'");
  assert.equal(didYouMean(""), null);
});

test("related pages: a shared start with a topic word points there; nothing shared gives none", () => {
  assert.deepEqual(relatedTopics("gro"), ["groceries", "gdp"], "'gro' starts 'groceries' and 'growth'");
  assert.ok(relatedTopics("weathr").includes("weather"), "a shared start is enough to point at the page");
  assert.deepEqual(relatedTopics("xyz qwe"), []);
  assert.deepEqual(relatedTopics("the and for"), [], "stop words never point anywhere");
});

test("answer: nothing matched gives the fix as a button, related pages as links, and the popular questions below", async () => {
  setLang("en");
  const fix = await run("hujn");
  assert.equal(fix.kind, "nomatch");
  assert.equal(fix.didYouMean.text, "hujan");
  assert.ok(fix.actions.some((x) => /home/.test(x.hash)), "the weather is on Home");
  assert.equal(fix.suggest, true);
  assert.match(fix.notes[0], /rule-based, not AI/, "the first note is still the honest one");

  const none = await run("asdf qwerty");
  assert.equal(none.kind, "nomatch"); assert.equal(none.didYouMean, null); assert.equal(none.actions.length, 0);
  assert.equal(none.suggest, true);
});
