/* PaperBuddy / Studify service worker.
   Network-first pass-through. Required for browser installability; keeps
   the app fresh and never serves stale chat HTML. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  event.respondWith(fetch(req).catch(() => new Response("Offline", { status: 503, headers: { "content-type": "text/plain" } })));
});
