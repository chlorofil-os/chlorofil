/**
 * The JSON at `url`, fetched without the HTTP cache; null when it is absent, unreadable or not
 * JSON. The browser's only plain JSON fetch, for the runtime config and the dev entry's files.
 */
export async function loadJson(url: string): Promise<unknown> {
  try {
    const response = await fetch(url, { cache: "no-store" });
    return response.ok ? ((await response.json()) as unknown) : null;
  } catch {
    return null;
  }
}

/**
 * The deployment's runtime config (12-factor, plan decision 96): the JSON at `url` (default
 * `config.json` beside index.html), fetched once; null when it is absent, unreadable or not JSON.
 * The app entry decides what the value means.
 */
export async function loadRuntimeConfig(url = "config.json"): Promise<unknown> {
  return loadJson(url);
}
