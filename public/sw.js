/**
 * The service worker exists to make one specific claim in the README true:
 * "Reviewing saved quizzes and flashcards works in airplane mode."
 *
 * Saved sets live in localStorage, so the data is already offline — but
 * without this, the *app* would not load offline to read them, and the claim
 * would be false on a technicality. That is the only reason this file exists.
 *
 * What it deliberately does NOT cache:
 *   - `/api/voice/*`  — audio is large and cloud voice is honestly offline-dead
 *   - Google's AI Logic endpoints — a cached model response would be a stale
 *     answer with a badge saying it was fresh, which is the one lie this app
 *     is built not to tell.
 */

const VERSION = "hsk-v1";
const SHELL = `${VERSION}-shell`;

/** The minimum needed to boot and read saved sets. */
const PRECACHE = ["/", "/index.html", "/manifest.webmanifest", "/icons/icon.svg"];

/**
 * Precache the built JS and CSS too, by reading them out of index.html.
 *
 * Caching only the HTML shell was not enough and failed in the worst way:
 * offline, the navigation succeeded, the cached index.html was served, and
 * then its `<script src="/assets/index-HASH.js">` could not load. The result
 * was a blank white page rather than an error — the app looked broken rather
 * than offline.
 *
 * The filenames carry a content hash that changes every build, so they cannot
 * be written down here. Parsing index.html at install time means this list is
 * always correct for the build that is actually being installed, with no
 * bundler plugin and no generated manifest to keep in sync.
 */
async function assetsFromIndex() {
  try {
    const response = await fetch("/index.html", { cache: "no-cache" });
    if (!response.ok) return [];
    const html = await response.text();
    const found = new Set();
    // src="..." and href="..." pointing anywhere under /assets/.
    for (const match of html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) {
      found.add(match[1]);
    }
    return [...found];
  } catch {
    return [];
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL);
      const everything = [...PRECACHE, ...(await assetsFromIndex())];
      // Settled, not addAll: addAll rejects the whole batch if one entry
      // 404s, which would leave the worker uninstalled and offline silently
      // broken. Individual puts let one missing icon be survivable.
      await Promise.allSettled(everything.map((path) => cache.add(path)));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => !key.startsWith(VERSION)).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Never cache voice, and never cache model traffic. See the header comment.
  if (url.pathname.startsWith("/api/")) return;
  if (url.hostname.endsWith("googleapis.com") || url.hostname.endsWith("google.com")) return;

  // Navigations: network first so a deploy is picked up, cache as the
  // airplane-mode fallback.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          void caches.open(SHELL).then((cache) => cache.put("/index.html", response.clone()));
          return response;
        })
        .catch(() => caches.match("/index.html").then((hit) => hit ?? Response.error())),
    );
    return;
  }

  // Same-origin assets: cache first. Vite fingerprints filenames, so a cached
  // asset can never be stale — a new build has new names.
  if (url.origin === self.location.origin) {
    event.respondWith(serveAsset(request, url));
  }
});

/**
 * Cache-first, with a lookup that actually finds things.
 *
 * `caches.match(request)` alone was silently missing entries that were
 * demonstrably in the cache. Two reasons, both worth defending against:
 *
 *   - `Vary`. The server sends `Vary: Accept-Encoding`, and a stored response
 *     only matches a request whose headers agree. `ignoreVary` turns that off,
 *     which is right here because the filename already carries a content hash.
 *   - Request identity. Vite emits `<script crossorigin>`, so the page's
 *     request is not byte-identical to the plain one `cache.add()` made at
 *     install. Matching the URL string instead sidesteps the comparison.
 *
 * The symptom of getting this wrong is the worst kind: offline, the cached
 * HTML loads, its script does not, and the student sees a blank white page
 * rather than anything that says "you are offline".
 */
async function serveAsset(request, url) {
  const cache = await caches.open(SHELL);

  const hit =
    (await cache.match(request, { ignoreVary: true })) ??
    (await cache.match(url.pathname, { ignoreVary: true }));
  if (hit) return hit;

  try {
    const response = await fetch(request);
    if (response.ok) void cache.put(request, response.clone());
    return response;
  } catch {
    // Offline and genuinely not cached. Returning a real Response rather than
    // letting the promise reject keeps the failure legible in devtools.
    return new Response("", { status: 504, statusText: "Offline and not cached" });
  }
}
