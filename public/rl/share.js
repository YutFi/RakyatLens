/* Share a calculator result: the phone's own share sheet where there is one, otherwise copy the result and its link.
 * Returns "shared", "cancelled" (the person closed the sheet), "copied", or "failed" (the screen then shows the text
 * so it can be copied by hand). `env` is passed in so tests can fake the browser. */
export async function shareResult({ title, text, url }, env = globalThis) {
  const nav = env && env.navigator;
  if (nav && typeof nav.share === "function") {
    try { await nav.share({ title, text, url }); return "shared"; }
    catch (e) { if (e && e.name === "AbortError") return "cancelled"; /* any other failure: try copying */ }
  }
  const both = text + "\n" + url;
  if (nav && nav.clipboard && typeof nav.clipboard.writeText === "function") {
    try { await nav.clipboard.writeText(both); return "copied"; } catch { /* blocked: fall through */ }
  }
  return "failed";
}
