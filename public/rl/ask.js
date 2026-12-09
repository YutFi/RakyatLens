/* "Ask about Malaysia...": a plain keyword router, not AI. It sends a question to the screen that will answer it.
 * Living and Discover are built in later stages, so for now it only chooses the screen and keeps the question.
 * English and Bahasa Melayu keywords. Returns { route, topic } or null when it has no idea. */
const INTENTS = [
  { topic: "fuel", route: "living", words: ["petrol", "ron95", "ron 95", "ron97", "diesel", "budi", "fuel", "minyak", "tangki", "tank"] },
  { topic: "groceries", route: "living", words: ["grocer", "basket", "barang", "runcit", "kedai", "supermarket", "egg", "telur", "chicken", "ayam", "rice", "beras"] },
  { topic: "inflation", route: "living", words: ["inflation", "inflasi", "cpi", "cost of living", "kos sara hidup", "price rise", "harga naik", "expensive", "mahal"] },
  { topic: "income", route: "living", words: ["salary", "gaji", "income", "pendapatan", "wage", "upah", "pay"] },
  { topic: "weather", route: "home", words: ["weather", "cuaca", "rain", "hujan", "hot", "panas", "temperature", "suhu", "flood", "banjir", "forecast", "ramalan"] },
  { topic: "population", route: "discover", words: ["population", "penduduk", "people live", "district", "daerah", "state", "negeri"] },
  { topic: "economy", route: "discover", words: ["gdp", "economy", "ekonomi", "unemploy", "jobless", "pengangguran", "job", "kerja", "tourism", "pelancongan", "bus", "bas", "train", "tren", "lrt", "mrt"] },
  { topic: "settings", route: "settings", words: ["language", "bahasa", "dark mode", "light mode", "theme", "tema", "privacy", "privasi", "settings", "tetapan"] },
];

/* Words of four letters or fewer must match a whole word ("hot" must not match "hotel"); longer ones match a word's
 * start, so "grocer" finds "groceries" and "unemploy" finds "unemployment". */
function hits(q, w) {
  return w.length <= 4 ? q.includes(" " + w + " ") : q.includes(" " + w);
}

export function routeQuestion(text) {
  const q = " " + String(text || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim() + " ";
  if (q.trim() === "") return null;
  let best = null;
  for (const it of INTENTS) {
    let score = 0;
    for (const w of it.words) if (hits(q, w)) score += w.length;
    if (score > 0 && (!best || score > best.score)) best = { route: it.route, topic: it.topic, score };
  }
  return best ? { route: best.route, topic: best.topic } : null;
}
