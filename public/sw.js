/* KidEase PWA worker for Chromium, including the Microsoft Store app (Edge).
 * Pages register /sw.js?v=9 so a cached copy of /sw.js cannot stay behind.
 * The iOS and Android shells do not register this file.
 * Documents, /api/, and /_serverFn are never cached.
 * The offline page is used only for a real network failure or navigator.onLine === false.
 * A 401 or Unauthorized response is not offline.
 * HTML is never written to the cache (stale /assets hashes break the page). */
const VERSION = "kidease-shell-v9";
const PRECACHE = [
  "/offline.html",
  "/manifest.webmanifest",
  "/manifest.microsoft.webmanifest",
  "/favicon.svg",
  "/icon-512.png",
  "/fonts/plus-jakarta-sans-latin.woff2",
  "/fonts/plus-jakarta-sans-latin-ext.woff2",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then(async (keys) => {
      // Drop the previous shell cache. A reload does not clear cookies or sign anyone out.
      const stale = keys.filter((key) => key !== VERSION);
      await Promise.all(stale.map((key) => caches.delete(key)));
      await self.clients.claim();
      if (!stale.length) return;
      const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      await Promise.all(
        clients.map((client) => {
          try {
            return client.navigate(client.url);
          } catch {
            return null;
          }
        }),
      );
    }),
  );
});

function sameOrigin(url) {
  return url.origin === self.location.origin;
}

function isChromeAsset(url) {
  const path = url.pathname;
  return (
    path.startsWith("/fonts/") ||
    path.startsWith("/icons/") ||
    path.startsWith("/favicon") ||
    path === "/icon-512.png" ||
    path === "/apple-touch-icon.png" ||
    path === "/manifest.webmanifest" ||
    path === "/manifest.microsoft.webmanifest" ||
    path === "/offline.html"
  );
}

function shouldBypass(url) {
  if (!sameOrigin(url)) return true;
  const path = url.pathname;
  // Hashed CSS/JS must always come from the current deploy.
  return (
    path.startsWith("/api/") ||
    path.startsWith("/_serverFn") ||
    path.startsWith("/ingest") ||
    path.startsWith("/assets/") ||
    path === "/img" ||
    path.startsWith("/img?") ||
    path === "/sw.js" ||
    path === "/channel-boot.js" ||
    path === "/asset-recover.js"
  );
}

function notificationPath(raw) {
  if (typeof raw !== "string" || !raw) return "/notifications";
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase();
    const ours = host === "kidease.ca" || host === "www.kidease.ca" || host.endsWith(".kidease.ca");
    if (url.protocol === "https:" && ours)
      return `${url.pathname}${url.search}` || "/notifications";
  } catch {
    /* ignore */
  }
  return "/notifications";
}

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {};
  }
  const title =
    typeof payload.title === "string" && payload.title.trim() ? payload.title.trim() : "KidEase";
  const body = typeof payload.body === "string" ? payload.body : "";
  const url = notificationPath(payload.url);
  // Background ring (FEATURE_CALL_PUSH): a call rings until answered or cancelled.
  if (payload.type === "call-cancel" && typeof payload.ringId === "string") {
    event.waitUntil(
      self.registration
        .getNotifications({ tag: "call-" + payload.ringId })
        .then((list) => list.forEach((n) => n.close())),
    );
    return;
  }
  if (payload.type === "call" && typeof payload.ringId === "string") {
    event.waitUntil(
      self.registration.showNotification(title, {
        body,
        icon: "/icon-512.png",
        tag: "call-" + payload.ringId,
        renotify: true,
        requireInteraction: true,
        vibrate: [400, 200, 400, 200, 400],
        actions: [
          { action: "answer", title: "Answer" },
          { action: "decline", title: "Decline" },
        ],
        data: { url, ringId: payload.ringId },
      }),
    );
    return;
  }
  // Reply / Approve tour buttons (lib/notification-actions.ts). Each opens a
  // KidEase screen; nothing is sent or approved from the notification itself.
  const actions = Array.isArray(payload.actions)
    ? payload.actions
        .filter(
          (a) =>
            a &&
            (a.action === "reply" || a.action === "approve_tour") &&
            typeof a.title === "string",
        )
        .slice(0, 2)
        .map((a) => ({ action: a.action, title: a.title.slice(0, 40) }))
    : [];
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icon-512.png",
      ...(actions.length ? { actions } : {}),
      data: { url },
    }),
  );
});

/** Keep in step with notificationActionUrl() in src/lib/notification-actions.ts. */
function actionPath(path, action) {
  if (action !== "reply" && action !== "approve_tour") return path;
  try {
    const url = new URL(path, self.location.origin);
    const thread = /^(?:\/fr)?\/inbox\/[^/?#]+/.test(url.pathname);
    if (action === "reply" && thread) url.searchParams.set("compose", "1");
    if (action === "approve_tour") url.searchParams.delete("compose");
    return `${url.pathname}${url.search}`;
  } catch {
    return path;
  }
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const raw = event.notification.data && event.notification.data.url;
  const url = actionPath(notificationPath(raw), event.action);
  event.waitUntil(self.clients.openWindow(url));
});

function isDocument(request) {
  return request.mode === "navigate" || request.destination === "document";
}

function isAuthFailure(error, response) {
  if (response && (response.status === 401 || response.status === 403)) return true;
  const message = error && typeof error.message === "string" ? error.message : "";
  return message === "Unauthorized" || message === "Not authorized" || message === "401";
}

function isNetworkFailure(error) {
  if (!error || isAuthFailure(error)) return false;
  return error instanceof TypeError || error.name === "TypeError";
}

function fetchDocument(request, tries) {
  return fetch(request, { cache: "no-store" }).catch((error) => {
    if (tries >= 2 || !isNetworkFailure(error)) return Promise.reject(error);
    return new Promise((resolve) => setTimeout(resolve, 800 * (tries + 1))).then(() =>
      fetchDocument(request, tries + 1),
    );
  });
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (!sameOrigin(url)) return;
  // Do not cache HTML. Offline only when the network itself fails.
  if (isDocument(request)) {
    // A cold start can fail the first request while the network wakes up, so
    // a network failure is retried twice (0.8 s, then 1.6 s) before the
    // offline page. An HTTP error status is a response, never offline.
    event.respondWith(
      fetchDocument(request, 0).catch((error) => {
        if (isAuthFailure(error)) return Promise.reject(error);
        const browserOffline = typeof navigator !== "undefined" && navigator.onLine === false;
        if (browserOffline || isNetworkFailure(error)) return caches.match("/offline.html");
        return Promise.reject(error);
      }),
    );
    return;
  }
  if (shouldBypass(url)) return;
  if (!isChromeAsset(url)) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          void caches.open(VERSION).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      // A network failure with nothing cached used to resolve undefined, which
      // the browser reports as a failed request (the latin-ext font was never
      // precached). Use the cached copy, else ask the network once more so the
      // page gets a real response or the real network error.
      .catch(() => caches.match(request).then((cached) => cached || fetch(request))),
  );
});

// Edge renders the Adaptive Card when the Windows widget is installed.
self.addEventListener("widgetinstall", (event) => {
  const definition = event.widget.definition;
  if (definition.tag !== "kidease-search") return;
  event.waitUntil(
    (async () => {
      const [template, data] = await Promise.all(
        [definition.msAcTemplate, definition.data].map(async (path) => {
          const url = new URL(path, self.location.origin);
          if (url.origin !== self.location.origin) throw new Error("Invalid widget URL");
          const response = await fetch(url);
          if (!response.ok) throw new Error("Widget content unavailable");
          return response.text();
        }),
      );
      await self.widgets.updateByTag(definition.tag, { template, data });
    })(),
  );
});
