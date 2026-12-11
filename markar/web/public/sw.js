// Markar service worker: web push notifications and opening the right screen on tap.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let p = {};
  try { p = event.data ? event.data.json() : {}; } catch { p = { title: "مركار", body: event.data && event.data.text() }; }
  const scope = self.registration.scope;
  const data = p.data || {};
  const url = data.order_id ? (scope.includes("/captain/") ? `${scope}` : `${scope}orders/${data.order_id}`) : scope;
  event.waitUntil(self.registration.showNotification(p.title || "مركار", {
    body: p.body || "", icon: "/icon-192.png", badge: "/icon-192.png", dir: "rtl", lang: "ar",
    tag: data.order_id || data.kind || undefined, renotify: true, data: { url },
    vibrate: data.kind === "offer" ? [300, 100, 300, 100, 300] : [120],
    requireInteraction: data.kind === "offer",
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || self.registration.scope;
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) if (c.url.startsWith(self.registration.scope)) { await c.focus(); c.navigate(url); return; }
    await self.clients.openWindow(url);
  })());
});
