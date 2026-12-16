/* "Ask about Malaysia...": a rule-based question reader. NOT AI, and the screen says so.
 *
 * It matches the words of a question against fixed word lists (English and Bahasa Melayu) and returns what the question
 * is about: { intent, litres, states, cmp, corrections, ... }. It never calls a service and never guesses a number.
 * ask-answer.js turns that into an answer from the data layer; this file is pure (no DOM, no network, no clock).
 *
 * Typo tolerance: a word of five letters or more matches a keyword if it starts with it ("grocer" finds "groceries"),
 * or if it is one edit away (two for long words) and begins with the same letter. Words of four letters or fewer must
 * match exactly, so "hot" never matches "hotel". Typos that were fixed are returned in `corrections` so the screen can
 * say "I read 'petrl' as 'petrol'". */
import { STATES } from "./areas.js";

/* ---------------------------------------------------------------- text helpers */

/* Lower case, no accents, no apostrophes; punctuation becomes a space; "ron 95" becomes "ron95". Digits and the
 * decimal point are kept so "7.5" stays one number. */
export function normalize(text) {
  return String(text == null ? "" : text).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/['’`]/g, "").replace(/\b(ron|budi)\s*-?\s*(95|97)\b/g, "$1$2")
    .replace(/[^a-z0-9.,]+/g, " ").split(" ").map((w) => w.replace(/^[.,]+|[.,]+$/g, "")).filter(Boolean).join(" ");
}

/* Damerau-Levenshtein (adjacent swaps count as one edit). */
export function editDistance(a, b) {
  const n = a.length, m = b.length;
  if (!n) return m; if (!m) return n;
  const d = Array.from({ length: n + 1 }, (_, i) => [i, ...Array(m).fill(0)]);
  for (let j = 1; j <= m; j++) d[0][j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[n][m];
}

/* 0 = no match, 1 = exact, 2 = starts with the keyword (stem), 3 = one or two typos. */
export function wordMatch(tok, kw) {
  if (tok === kw) return 1;
  if (kw.length >= 5 && tok.startsWith(kw)) return 2;
  if (kw.length >= 5 && !/\d/.test(kw) && tok.length >= 5 && tok[0] === kw[0] && Math.abs(tok.length - kw.length) <= 2) {
    if (editDistance(tok, kw) <= (kw.length >= 9 ? 2 : 1)) return 3;
  }
  return 0;
}

/* Does the keyword (one word or a phrase) appear in the tokens? Returns { kind, at } or null. */
function find(tokens, kw) {
  const parts = kw.split(" ");
  for (let i = 0; i + parts.length <= tokens.length; i++) {
    let worst = 1, ok = true;
    for (let j = 0; j < parts.length; j++) {
      const m = wordMatch(tokens[i + j], parts[j]);
      if (!m) { ok = false; break; }
      worst = Math.max(worst, m);
    }
    if (ok) return { kind: worst, at: i, len: parts.length };
  }
  return null;
}

/* ---------------------------------------------------------------- word lists */

/* [keyword, weight]. English and Bahasa Melayu together: people mix them. */
const LEX = {
  fuel: [["petrol", 3], ["ron95", 3], ["ron97", 3], ["diesel", 3], ["budi95", 3], ["budi", 3], ["fuel", 3], ["minyak", 3], ["petroleum", 3],
    ["gasoline", 3], ["tangki", 3], ["tank", 3], ["pump price", 3]],
  inflation: [["inflation", 3], ["inflasi", 3], ["cpi", 3], ["cost of living", 3], ["kos sara hidup", 3], ["living cost", 3], ["consumer prices", 3],
    ["price rise", 2], ["prices rising", 2], ["prices rise", 2], ["harga naik", 2], ["kenaikan harga", 2], ["harga barang naik", 2], ["expensive", 1], ["mahal", 1]],
  groceries: [["grocery", 3], ["groceries", 3], ["grocer", 3], ["basket", 3], ["runcit", 3], ["barang dapur", 3], ["barangan", 3], ["barang", 2], ["supermarket", 3],
    ["cooking oil", 5], ["minyak masak", 5], ["egg", 3], ["eggs", 3], ["telur", 3], ["chicken", 3], ["ayam", 3], ["rice", 3], ["beras", 3], ["sayur", 3],
    ["vegetables", 3], ["vegetable", 3], ["bread", 3], ["roti", 3], ["milk", 3], ["susu", 3], ["sugar", 3], ["gula", 3], ["fish", 3], ["ikan", 3], ["food", 2], ["makanan", 2]],
  weather: [["weather", 3], ["cuaca", 3], ["rain", 3], ["raining", 3], ["hujan", 3], ["temperature", 3], ["suhu", 3], ["forecast", 3], ["ramalan", 3],
    ["hot", 3], ["panas", 3], ["umbrella", 3], ["payung", 3], ["humid", 3], ["lembap", 3]],
  population: [["population", 3], ["populasi", 3], ["penduduk", 3], ["how many people", 3], ["berapa orang", 3], ["berapa penduduk", 3], ["people live", 3], ["orang tinggal", 3]],
  jobs: [["unemployment", 3], ["unemployed", 3], ["unemploy", 3], ["jobless", 3], ["pengangguran", 3], ["jobs", 3], ["job", 3], ["labour", 3], ["labor", 3],
    ["buruh", 3], ["employment", 3], ["pekerjaan", 3], ["kerja", 3], ["lantikan", 1]],
  gdp: [["gdp", 3], ["kdnk", 3], ["economy", 3], ["ekonomi", 3], ["economic", 3], ["growth", 2], ["pertumbuhan", 2], ["recession", 3], ["kemelesetan", 3]],
  income: [["salary", 3], ["gaji", 3], ["income", 3], ["pendapatan", 3], ["wage", 3], ["wages", 3], ["upah", 3], ["earn", 3], ["earnings", 3], ["pay", 3]],
  transport: [["vehicle", 3], ["vehicles", 3], ["kenderaan", 3], ["electric", 3], ["elektrik", 3], ["ev", 3], ["evs", 3], ["registrations", 3], ["registration", 3], ["kereta", 3], ["car", 3], ["cars", 3]],
  today: [["happening", 4], ["berlaku", 4], ["summary", 4], ["ringkasan", 4], ["overview", 4], ["terkini", 4], ["briefing", 4], ["whats new", 4], ["apa baru", 4],
    ["today", 1], ["hari ini", 1], ["harini", 1]],
  settings: [["dark mode", 3], ["light mode", 3], ["theme", 3], ["tema", 3], ["settings", 3], ["tetapan", 3], ["privacy", 3], ["privasi", 3], ["language", 3], ["tukar bahasa", 3], ["bahasa", 2]],
  help: [["help", 3], ["bantuan", 3], ["tolong", 3], ["what can you do", 4], ["apa boleh", 4], ["are you ai", 4], ["adakah awak ai", 4], ["is this ai", 4], ["who are you", 4],
    ["siapa awak", 4], ["how does this work", 4], ["hello", 2], ["hi", 2], ["hai", 2], ["helo", 2], ["salam", 2], ["ai", 2]],
};

/* Words that say "compare" or "cheaper"; they change how an answer is worded and can start the state-comparison rule. */
const CMP = [["cheaper", 1], ["cheapest", 1], ["cheap", 1], ["murah", 1], ["termurah", 1], ["lowest", 1], ["more expensive", 1], ["less expensive", 1],
  ["expensive", 1], ["mahal", 1], ["termahal", 1], ["affordable", 1], ["better value", 1], ["worth it", 1], ["cost of living", 1], ["kos sara hidup", 1], ["living cost", 1], ["lower cost", 1]];
/* "this is about places", without naming one. */
const PLACE = ["state", "states", "negeri", "district", "districts", "daerah", "region", "area", "kawasan", "where", "which state", "negeri mana", "mana"];
const COMPARE_WORDS = ["compare", "comparison", "bandingkan", "perbandingan", "versus", "vs", "berbanding", "than", "between"];
const KEEP_UP = ["keep up", "keeping up", "keeps up", "cukup", "mengikut", "kekal", "prices", "harga", "inflation", "inflasi", "cost of living", "kos sara hidup"];
const FILL = ["fill", "isi", "top up", "refuel", "full", "penuh"];
const COST_Q = ["how much", "berapa", "cost", "kos", "pay", "bayar"];
/* Things people ask that the app has no data for. The answer says so instead of guessing. */
const UNSUPPORTED = ["bus", "bas", "train", "tren", "lrt", "mrt", "ktm", "flight", "flights", "penerbangan", "traffic", "trafik", "election", "pilihan raya",
  "stock", "stocks", "saham", "exchange rate", "kadar tukaran", "ringgit", "bitcoin", "crypto", "news", "berita", "flood", "banjir", "haze", "jerebu", "air quality",
  "rent", "sewa", "house price", "harga rumah", "loan", "pinjaman", "tax", "cukai", "epf", "kwsp"];

/* "last two weeks", "2 minggu lepas", "over the last year", "a month ago". Returns { n, unit, days } with unit "day" | "week" |
 * "month" | "year", or null. "fortnight" is two weeks. */
const NUM_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, a: 1, an: 1,
  satu: 1, dua: 2, "dua belas": 12, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, lapan: 8, sembilan: 9, sepuluh: 10 };
const UNIT_OF = { day: "day", days: "day", hari: "day", week: "week", weeks: "week", minggu: "week", month: "month", months: "month", bulan: "month",
  year: "year", years: "year", tahun: "year" };
const UNIT_DAYS = { day: 1, week: 7, month: 30, year: 365 };
export function parsePeriod(text) {
  // "seminggu" = one week, and so on; "hari ini" (today) is not a period, so a bare unit needs "last" / "lepas" or a number
  const norm = normalize(text).replace(/\bsehari\b/g, "1 hari").replace(/\bseminggu\b/g, "1 minggu").replace(/\bsebulan\b/g, "1 bulan").replace(/\bsetahun\b/g, "1 tahun");
  if (/(^| )fortnights?( |$)/.test(norm)) return { n: 2, unit: "week", days: 14 };
  const m = /(?:^| )(?:(\d{1,3})|(dua belas|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|an?|satu|dua|tiga|empat|lima|enam|tujuh|lapan|sembilan|sepuluh))? ?(days?|hari|weeks?|minggu|months?|bulan|years?|tahun)(?= |$)/.exec(norm);
  if (!m) return null;
  if (!m[1] && !m[2] && !/(^| )(last|past|previous|lepas|lalu|ago)( |$)/.test(norm)) return null;
  const n = m[1] ? Number(m[1]) : m[2] ? NUM_WORDS[m[2]] : 1;
  const unit = UNIT_OF[m[3]];
  if (!(n >= 1) || !unit) return null;
  return { n, unit, days: n * UNIT_DAYS[unit] };
}

/* Words that ask how something moved: they turn a petrol question into a comparison over time. */
const HIST = ["ago", "earlier", "previous", "before", "since", "history", "sejarah", "lepas", "lalu", "sebelum", "trend", "tren", "naik", "turun",
  "going up", "going down", "rising", "falling", "rise", "fall", "increase", "decrease", "change", "changed", "changes", "perubahan", "berubah",
  "compare", "comparison", "bandingkan", "perbandingan", "versus", "vs"];
/* Topics that have a history figure in the data: petrol (weekly) and inflation (monthly). */
const HISTORY_TOPICS = ["fuel", "inflation"];

/* State names and the places people use for them. */
const STATE_WORDS = {
  johor: ["johor", "johor bahru", "jb"], kedah: ["kedah", "alor setar"], kelantan: ["kelantan", "kota bharu"], melaka: ["melaka", "malacca"],
  "negeri-sembilan": ["negeri sembilan", "seremban"], pahang: ["pahang", "kuantan"], perak: ["perak", "ipoh"], perlis: ["perlis", "kangar"],
  "pulau-pinang": ["pulau pinang", "penang", "george town", "georgetown"], sabah: ["sabah", "kota kinabalu", "kk"], sarawak: ["sarawak", "kuching"],
  selangor: ["selangor", "shah alam"], terengganu: ["terengganu", "kuala terengganu"],
  "wp-kuala-lumpur": ["kuala lumpur", "kl", "wp kuala lumpur"], "wp-labuan": ["labuan"], "wp-putrajaya": ["putrajaya"],
};

/* Tried in this order when two topics score the same. */
const PRIORITY = ["fuel", "inflation", "groceries", "weather", "jobs", "gdp", "income", "population", "transport", "settings", "help", "today"];

/* ---------------------------------------------------------------- reading a question */

/* "50 litres", "50-litre", "50l", "7.5 liter". Returns a number, or null. A number next to "ron" or "budi" is a grade, not litres. */
export function extractLitres(text) {
  const s = " " + normalize(text) + " ";
  const m = /[ ](\d{1,5}(?:[.,]\d{1,2})?)\s*-?\s*(?:litres?|liters?|ltrs?|lt|l)(?=[ ]|$)/.exec(s);
  if (!m) return null;
  const n = Number(m[1].replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/* The states named in the question, in the order they appear, once each. */
export function extractStates(tokens) {
  const hits = [];
  for (const [id, words] of Object.entries(STATE_WORDS)) {
    let at = null;
    for (const w of words) {
      // a state is named by its exact words; one typo is allowed only in names of six letters or more ("selangur")
      const parts = w.split(" ");
      for (let i = 0; i + parts.length <= tokens.length; i++) {
        const ok = parts.every((p, j) => tokens[i + j] === p || (p.length >= 6 && wordMatch(tokens[i + j], p) === 3));
        if (ok && (at == null || i < at)) at = i;
      }
    }
    if (at != null) hits.push({ id, at });
  }
  return hits.sort((a, b) => a.at - b.at).map((x) => x.id);
}

const anyOf = (tokens, list) => list.some((k) => find(tokens, k));

/* Reads a question. Always returns an object; `intent` is null when the words match nothing we know.
 * Intents: fuel_fill, fuel, pay_check, cheaper_state, compare_states, inflation, groceries, weather, jobs, gdp, income, population,
 * transport, today, settings, help, unsupported. */
export function parseQuestion(text) {
  const raw = String(text == null ? "" : text).slice(0, 200);
  const norm = normalize(raw), tokens = norm ? norm.split(" ") : [];
  const out = { input: raw.trim(), intent: null, litres: null, assumedLitres: false, states: [], cmp: false, corrections: [], unsupported: null, score: 0, history: null };
  if (!tokens.length) return out;

  const states = extractStates(tokens);
  out.states = states;
  out.litres = extractLitres(raw);
  out.cmp = anyOf(tokens, CMP.map((c) => c[0]));

  // score each topic; remember typos that were fixed
  const scores = {}, corrections = [];
  for (const [intent, list] of Object.entries(LEX)) {
    let sum = 0;
    for (const [kw, w] of list) {
      const m = find(tokens, kw);
      if (!m) continue;
      sum += m.kind === 3 ? w * 0.75 : w;
      if (m.kind === 3) { const from = tokens.slice(m.at, m.at + m.len).join(" "); if (!corrections.some((c) => c.from === from)) corrections.push({ from, to: kw }); }
    }
    if (sum > 0) scores[intent] = sum;
  }
  const score = (k) => scores[k] || 0;
  const unsup = UNSUPPORTED.find((w) => find(tokens, w));
  const topics = PRIORITY.filter((k) => !["help", "settings", "today"].includes(k) && score(k) > 0);
  const strongTopic = topics.filter((k) => k !== "inflation").length > 0;

  const done = (intent, extra = {}) => Object.assign(out, { intent, corrections, score: score(intent) }, extra);

  const tank = anyOf(tokens, ["tank", "tangki"]);
  const fuelish = score("fuel") > 0 || out.litres != null && (anyOf(tokens, FILL) || anyOf(tokens, ["litre", "litres", "liter", "liters"]));

  if (score("help") >= 4 || (score("help") >= 2 && !topics.length && !states.length)) return done("help");

  // a fill-up: "how much to fill a 50-litre tank", "isi 40 liter berapa"
  if (fuelish && (out.litres != null || (tank && (anyOf(tokens, FILL) || anyOf(tokens, COST_Q))))) {
    if (out.litres == null) { out.litres = 50; out.assumedLitres = true; }
    return done("fuel_fill");
  }
  // "petrol last two weeks", "is petrol going up?", "inflation over the last year": a comparison over time from stored figures
  const period = parsePeriod(raw);
  const asksHistory = period != null || anyOf(tokens, HIST);
  if (asksHistory && score("fuel") > 0 && !out.litres) {
    return done("fuel_history", { history: { topic: "fuel", n: period ? period.n : 4, unit: period ? period.unit : "week", days: period ? period.days : 28, assumed: !period } });
  }
  if (period && score("inflation") > 0) {
    return done("inflation_history", { history: { topic: "inflation", n: period.n, unit: period.unit, days: period.days, assumed: false } });
  }
  // "is my pay keeping up with prices"
  if (score("income") > 0 && anyOf(tokens, KEEP_UP)) return done("pay_check");
  // "which state is cheaper to live in": there is no cost-of-living level by state, so this has its own honest answer
  const placeWord = anyOf(tokens, PLACE);
  if (out.cmp && !strongTopic && (states.length || placeWord)) return done("cheaper_state");

  // the best-scoring topic
  let best = null;
  for (const k of PRIORITY) if (score(k) > 0 && (!best || score(k) > score(best))) best = k;
  if (best && score(best) >= 1 && !(best === "today" && (unsup || states.length))) {
    return done(best);
  }
  if (unsup) return done("unsupported", { unsupported: unsup });
  if (states.length) return done("compare_states");
  if (anyOf(tokens, COMPARE_WORDS) && placeWord) return done("compare_states");
  return out;
}

/* ---------------------------------------------------------------- when nothing matches: a fix, or where to look */

/* Single words we know (for "did you mean"): topic words, unsupported topics and state words. */
function vocabulary() {
  const words = new Set();
  for (const list of Object.values(LEX)) for (const [kw] of list) if (!kw.includes(" ")) words.add(kw);
  for (const w of UNSUPPORTED) if (!w.includes(" ")) words.add(w);
  for (const names of Object.values(STATE_WORDS)) for (const w of names) if (!w.includes(" ")) words.add(w);
  return [...words];
}
const VOCAB = vocabulary();
const STOP = ["the", "and", "for", "how", "what", "what's", "are", "you", "can", "tell", "about", "much", "many", "this", "that", "with", "from",
  "me", "my", "in", "of", "to", "it", "at", "on", "do", "does", "will", "get", "is", "was", "dan", "dengan", "untuk", "apa", "yang", "ini", "itu",
  "di", "ke", "dari", "saya", "awak", "berapa", "bila", "boleh", "ada", "tak", "tidak", "atau",
  "price", "prices", "harga", "rate", "rates", "kadar", "latest", "now", "data", "show", "give", "list", "please", "tell"];

/* The question with each misspelt word replaced by the closest word we know, or null when nothing was changed or the fixed
 * question still matches nothing. Only words of four letters or more are fixed, and only within one or two edits. */
export function didYouMean(text) {
  const norm = normalize(text);
  if (!norm) return null;
  let changed = false;
  const fixed = norm.split(" ").map((tok) => {
    if (tok.length < 4 || /\d/.test(tok) || STOP.includes(tok)) return tok;
    if (VOCAB.some((kw) => wordMatch(tok, kw))) return tok;
    let best = null, bd = 9;
    for (const kw of VOCAB) {
      if (Math.abs(kw.length - tok.length) > 2) continue;
      const d = editDistance(tok, kw);
      if (d < bd && d <= (tok.length <= 4 ? 1 : 2) && (d === 1 || kw[0] === tok[0])) { bd = d; best = kw; }
    }
    if (best) { changed = true; return best; }
    return tok;
  });
  if (!changed) return null;
  const candidate = fixed.join(" ");
  return parseQuestion(candidate).intent ? candidate : null;
}

/* The topics a question seems to be about, by a shared start of three letters with a topic word ("gro" finds groceries).
 * Used to offer related pages when nothing matched. Returns topic keys in PRIORITY order, at most three. */
export function relatedTopics(text) {
  const tokens = normalize(text).split(" ").filter((w) => w.length >= 3 && !STOP.includes(w) && !/\d/.test(w));
  if (!tokens.length) return [];
  const hit = new Set();
  for (const [intent, list] of Object.entries(LEX)) {
    for (const [kw] of list) {
      if (kw.includes(" ")) continue;
      if (tokens.some((tok) => tok.slice(0, 3) === kw.slice(0, 3) && kw.length >= 3)) hit.add(intent);
    }
  }
  return PRIORITY.filter((k) => hit.has(k) && !["help", "settings", "today"].includes(k)).slice(0, 3);
}

/* ---------------------------------------------------------------- suggested questions */

/* Keys of the suggested questions in the dictionaries (aq_sug_<n>), in the order they are offered. */
export const SUGGESTIONS = [1, 2, 3, 4, 5, 6, 7, 8];

/* ---------------------------------------------------------------- the old routing, kept for links and tests */

const ROUTES = {
  fuel: ["home", "fuel"], fuel_fill: ["calculations", "fuel"], groceries: ["grocery", "groceries"], inflation: ["discover", "inflation"], pay_check: ["calculations", "pay"],
  cheaper_state: ["discover", "inflation"], income: ["discover", "income"], weather: ["home", "weather"], population: ["discover", "population"],
  compare_states: ["discover", "states"], gdp: ["discover", "gdp"], jobs: ["discover", "jobs"],
  transport: ["discover", "transport"], settings: ["settings", "settings"],
  fuel_history: ["home", "fuel"], inflation_history: ["discover", "inflation"],
};

/* The screen that holds the answer to a question: { route, topic }, or null. */
export function routeQuestion(text) {
  const p = parseQuestion(text), r = p.intent && ROUTES[p.intent];
  return r ? { route: r[0], topic: r[1] } : null;
}
