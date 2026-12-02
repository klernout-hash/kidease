/**
 * If hashed /assets/* CSS or JS 404, the document is stale (SW or HTTP cache).
 * Unregister every service worker, drop Cache Storage, reload once.
 */
(function () {
  var FLAG = "ke-asset-recover";
  var CHUNK = "ke-chunk-reload";

  function flagged() {
    try {
      return sessionStorage.getItem(FLAG) === "1";
    } catch {
      return false;
    }
  }

  function flag() {
    try {
      sessionStorage.setItem(FLAG, "1");
    } catch {
      /* ignore */
    }
  }

  function clearFlag() {
    try {
      sessionStorage.removeItem(FLAG);
    } catch {
      /* ignore */
    }
  }

  function markChunk() {
    try {
      sessionStorage.setItem(CHUNK, "1");
    } catch {
      /* ignore */
    }
  }

  function chunkReloadPending() {
    try {
      return sessionStorage.getItem(CHUNK) === "1";
    } catch {
      return false;
    }
  }

  function isChunkMiss(message) {
    return /dynamically imported module|loading chunk|module script|mime type|text\/html|chunkloaderror/i.test(
      String(message || ""),
    );
  }

  function isHashedAsset(url) {
    return typeof url === "string" && url.indexOf("/assets/") !== -1;
  }

  // Ad blockers that match "posthog" in the URL fail this file on every page.
  // That is not a stale document. Reloading it loops (the flag clears on load).
  function isBlockedAnalytics(url) {
    return typeof url === "string" && /posthog/i.test(url);
  }

  function hashedAssetUrl(value) {
    if (typeof value !== "string" || isBlockedAnalytics(value)) return "";
    var match = value.match(/https?:\/\/[^)\s"']+\/assets\/[^)\s"'?]+\.(?:js|css)/i);
    if (match && !isBlockedAnalytics(match[0])) return match[0];
    if (value.indexOf("/assets/") === -1 || !/\.(?:js|css)(?:$|\?)/i.test(value)) return "";
    try {
      var url = new URL(value, location.origin).href;
      return isBlockedAnalytics(url) ? "" : url;
    } catch {
      return "";
    }
  }

  function reloadFresh() {
    var reload = function () {
      try {
        var url = new URL(location.href);
        url.searchParams.set("ke_asset", String(Date.now()));
        location.replace(url.toString());
      } catch (err) {
        location.reload();
      }
    };
    var jobs = [];
    if ("serviceWorker" in navigator) {
      jobs.push(
        navigator.serviceWorker.getRegistrations().then(function (regs) {
          return Promise.all(
            regs.map(function (reg) {
              return reg.unregister();
            }),
          );
        }),
      );
    }
    if (self.caches && caches.keys) {
      jobs.push(
        caches.keys().then(function (keys) {
          return Promise.all(
            keys.map(function (key) {
              return caches.delete(key);
            }),
          );
        }),
      );
    }
    Promise.all(jobs).then(reload).catch(reload);
  }

  function recover() {
    if (flagged()) return;
    flag();
    reloadFresh();
  }

  // A missing chunk used to be saved as HTML for a day. Ask the network again
  // before reloading so a file that exists now replaces that cached miss.
  function heal(url) {
    if (flagged()) return;
    flag();
    var target = hashedAssetUrl(url);
    if (!target || typeof fetch !== "function") {
      reloadFresh();
      return;
    }
    fetch(target, { cache: "reload", credentials: "same-origin" })
      .then(function (res) {
        var type = (res.headers.get("content-type") || "").toLowerCase();
        if (res.ok && (type.indexOf("javascript") !== -1 || type.indexOf("text/css") !== -1)) {
          reloadFresh();
          return;
        }
        reloadFresh();
      })
      .catch(function () {
        reloadFresh();
      });
  }

  window.addEventListener(
    "error",
    function (event) {
      var el = event.target;
      if (!el || el === window) {
        var message = event.message ? String(event.message) : "";
        var filename = event.filename ? String(event.filename) : "";
        if (isBlockedAnalytics(message) || isBlockedAnalytics(filename) || !isChunkMiss(message)) return;
        markChunk();
        heal(filename || message);
        return;
      }
      var url = el.href || el.src || "";
      if (!isHashedAsset(url) || isBlockedAnalytics(url)) return;
      if (el.tagName === "LINK" || el.tagName === "SCRIPT") {
        markChunk();
        heal(url);
      }
    },
    true,
  );

  window.addEventListener("unhandledrejection", function (event) {
    var reason = event.reason;
    var message = reason && reason.message ? String(reason.message) : String(reason || "");
    if (isBlockedAnalytics(message) || !isChunkMiss(message)) return;
    if (event.preventDefault) event.preventDefault();
    markChunk();
    heal(message);
  });

  window.addEventListener("vite:preloadError", function (event) {
    var payload = event && event.payload;
    var message = payload && payload.message ? String(payload.message) : "";
    var url = payload && payload.url ? String(payload.url) : message;
    if (isBlockedAnalytics(url) || isBlockedAnalytics(message)) {
      if (event.preventDefault) event.preventDefault();
      return;
    }
    // Cancelling makes Vite resolve the import to undefined (KIDEASE-1). Only
    // cancel when this file is about to reload the page. After the one reload,
    // let the import throw so the page's error screen handles it.
    if (flagged()) return;
    if (event.preventDefault) event.preventDefault();
    markChunk();
    heal(url || message);
  });

  window.addEventListener("load", function () {
    var sheets = document.querySelectorAll('link[rel="stylesheet"][href*="/assets/"]');
    for (var i = 0; i < sheets.length; i++) {
      if (!sheets[i].sheet) {
        recover();
        return;
      }
    }
    // A missing JS chunk must reload only once. CSS can be fine on that page.
    if (chunkReloadPending()) return;
    clearFlag();
  });

  // Errors that fired before this file ran (a stale document loads it late)
  // still show up as 404 resource entries. One hard navigation, then stop.
  if (typeof performance !== "undefined" && performance.getEntriesByType) {
    var seen = performance.getEntriesByType("resource");
    for (var n = 0; n < seen.length; n++) {
      var entry = seen[n];
      if (!entry || entry.responseStatus !== 404 || isBlockedAnalytics(entry.name)) continue;
      if (!isHashedAsset(entry.name) || !/\.(?:js|css)(?:$|\?)/i.test(entry.name)) continue;
      markChunk();
      recover();
      break;
    }
  }
})();
