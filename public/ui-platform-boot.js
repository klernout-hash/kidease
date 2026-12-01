/* Phone conventions before the app starts: html[data-ui-platform="ios" | "android" | "web"].
   Mirrors detectUiPlatform() in src/lib/ui-platform.ts. Keep the two in step and bump
   ?v= in __root.tsx when this file changes (the edge keeps boot scripts a long time). */
(function () {
  try {
    var c = window.Capacitor;
    var cap = c && c.getPlatform ? String(c.getPlatform() || "").toLowerCase() : "";
    var ua = navigator.userAgent || "";
    var p = "web";
    if (cap === "ios" || cap === "android") p = cap;
    else if (/iPhone|iPad|iPod/i.test(ua)) p = "ios";
    else if (/Android/i.test(ua)) p = "android";
    else if (/Macintosh|Mac OS X/.test(ua) && (navigator.maxTouchPoints || 0) > 1) p = "ios";
    document.documentElement.dataset.uiPlatform = p;
  } catch (e) {
    /* plain web conventions */
  }
})();
