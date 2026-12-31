/** What a server answers that is busy for a moment. GitHub Pages does so now and then, mostly after an update. */
const BUSY = new Set([429, 500, 502, 503, 504]);

/** Asks the website for a file. A busy server is asked again after each of the waits (in ms), before its answer counts. */
export async function fetchFile(url: string | URL, waits: readonly number[] = [150, 600]): Promise<Response> {
  for (const wait of waits) {
    const res = await fetch(url);
    if (!BUSY.has(res.status)) return res;
    await new Promise((go) => setTimeout(go, wait));
  }
  return fetch(url);
}
