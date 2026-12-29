/**
 * The JSON at `url`, fetched without the HTTP cache; null when it is absent, unreadable or not
 * JSON.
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
 * The deployment's runtime config: the JSON at `url` (default beside index.html), or null. The app
 * entry decides what the value means.
 */
export async function loadRuntimeConfig(url = "config.json"): Promise<unknown> {
  return loadJson(url);
}
