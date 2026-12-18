const CACHE_PREFIX = "jumping-jax-pwa-";
const CACHE_NAME = `${CACHE_PREFIX}v1`;
const DASHBOARD_START = "/dashboard-start.html";
const OFFLINE_URL = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll([OFFLINE_URL, DASHBOARD_START].map(url => new Request(url, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  if (request.method !== "GET" || request.mode !== "navigate") {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) {
    return;
  }

  // Legacy home-screen installs still open this exact URL. Only cache the
  // static launch decision, never the signed-in dashboard or check-in data.
  if (url.pathname === "/admin/check-in" && !url.search &&
      (!request.referrer || request.referrer === "about:client")) {
    event.respondWith(caches.match(DASHBOARD_START).then(response => response || fetch(request)));
    return;
  }

  event.respondWith(
    fetch(request).catch(async () => {
      const cached = await caches.match(OFFLINE_URL);
      return cached || Response.error();
    }),
  );
});

self.addEventListener("push", (event) => {
  const data = event.data?.json() || {};
  event.waitUntil(
    self.registration.showNotification(data.title || "Jumping Jax Morning Brief", {
      body: data.body || "Your morning brief is ready.",
      icon: "/logo.png",
      badge: "/logo.png",
      tag: "jumping-jax-morning-brief",
      renotify: true,
      data: { url: data.url || "/admin" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow(event.notification.data?.url || "/admin"));
});
