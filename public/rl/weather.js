/* Current weather for a state's capital from Open-Meteo (free, no key, CSP allows the host). Coordinates are the
 * capital's, so the card says "near <capital>"; the person's position is never asked for. */
const WMO = [
  // [codes, key, icon]
  [[0], "wx_clear", "sun"],
  [[1, 2], "wx_partly", "cloud-sun"],
  [[3], "wx_cloudy", "cloud"],
  [[45, 48], "wx_fog", "cloud-fog"],
  [[51, 53, 55, 56, 57], "wx_drizzle", "cloud-drizzle"],
  [[61, 63, 65, 66, 67, 80, 81, 82], "wx_rain_word", "cloud-rain"],
  [[95, 96, 99], "wx_storm", "cloud-lightning"],
];
export function describeCode(code) {
  for (const [codes, key, icon] of WMO) if (codes.includes(code)) return { key, icon };
  return { key: "wx_unknown", icon: "cloud" };
}

export function weatherUrl(lat, lon) {
  return "https://api.open-meteo.com/v1/forecast?latitude=" + encodeURIComponent(lat) + "&longitude=" + encodeURIComponent(lon) +
    "&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max" +
    "&forecast_days=3&timezone=Asia%2FKuala_Lumpur";
}

/* Open-Meteo JSON -> what the card shows, or null if anything needed is missing (never a made-up number). */
export function deriveWeather(j) {
  const c = j && j.current, d = j && j.daily;
  if (!c || typeof c.temperature_2m !== "number" || typeof c.weather_code !== "number" || typeof c.time !== "string") return null;
  const first = (a) => (Array.isArray(a) && typeof a[0] === "number" ? a[0] : null);
  const at = (a, i) => (Array.isArray(a) && typeof a[i] === "number" ? a[i] : null);
  // the next days (today first), for the three-day strip; a day with no date or no rain chance is left out, never filled in
  const days = [];
  if (d && Array.isArray(d.time)) {
    for (let i = 0; i < d.time.length && i < 3; i++) {
      if (typeof d.time[i] !== "string" || at(d.precipitation_probability_max, i) == null) continue;
      days.push({ date: d.time[i].slice(0, 10), code: at(d.weather_code, i), high: at(d.temperature_2m_max, i), low: at(d.temperature_2m_min, i), rainChance: at(d.precipitation_probability_max, i) });
    }
  }
  return {
    temp: Math.round(c.temperature_2m),
    code: c.weather_code,
    time: c.time,                                   // local Malaysia time, "2026-12-09T10:45"
    high: d ? first(d.temperature_2m_max) : null,
    low: d ? first(d.temperature_2m_min) : null,
    rainChance: d ? first(d.precipitation_probability_max) : null,
    days,
  };
}
