/* PaperBuddy / Studify service worker.
   Network-first pass-through. Required for browser installability; keeps
   the app fresh and never serves stale chat HTML or JS. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil((async () => {
  try {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));
  } catch {}
  await self.clients.claim();
})()));
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  const shell = req.mode === "navigate" || /\.(html|js|css|webmanifest)$/i.test(url.pathname);
  const request = shell ? new Request(req, { cache: "no-store" }) : req;
  event.respondWith(fetch(request).catch(() => new Response("Offline", { status: 503, headers: { "content-type": "text/plain" } })));
});
