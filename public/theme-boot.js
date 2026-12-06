(function () {
  // Light is the default for new visitors. A saved Light / Dark / System choice wins.
  var supportsSystem = /^\/(?:fr(?:\/|$))?(?:account|menu)?\/?$/.test((window.location && window.location.pathname) || "");
  var pref = supportsSystem ? "system" : "light";
  try {
    var raw = window.localStorage.getItem("kidease-theme");
    if (raw === "light" || raw === "dark" || raw === "system") pref = raw;
  } catch {
    /* storage blocked: keep the light default */
  }
  var dark = false;
  try {
    dark = pref === "system" && !!window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  } catch {
    dark = false;
  }
  // Dark mode is not finished: paint Light only and keep the saved choice
  // (src/lib/theme.ts DARK_MODE_READY). Flip both together.
  var DARK_READY = false;
  if (!DARK_READY && !supportsSystem) {
    pref = "light";
    dark = false;
  }
  var resolved = pref === "dark" || dark ? "dark" : "light";
  var r = document.documentElement;
  if (/Android|Silk|Kindle|HarmonyOS|HuaweiBrowser/i.test(window.navigator && window.navigator.userAgent || "")) {
    r.dataset.tabPlatform = "android";
  }
  r.dataset.theme = pref;
  r.dataset.resolvedTheme = resolved;
  r.style.colorScheme = resolved;
})();
