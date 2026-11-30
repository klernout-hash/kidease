(function () {
  // Light is the default for new visitors. A saved Light / Dark / System choice wins.
  var pref = "light";
  try {
    var raw = window.localStorage.getItem("kidease-theme");
    if (raw === "light" || raw === "dark" || raw === "system") pref = raw;
  } catch {
    /* storage blocked: keep the light default */
  }
  var dark = false;
  var r = document.documentElement;
  // Desks (home, search, every signed-in desk) use the approved light look only.
  // System stays light there until a reviewed dark desk theme exists. An explicit
  // Dark choice still turns dark everywhere.
  var lightDesk = !!(r.dataset && r.dataset.desk === "1");
  try {
    dark = pref === "system" && !lightDesk && !!window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  } catch {
    dark = false;
  }
  var resolved = pref === "dark" || dark ? "dark" : "light";
  r.dataset.theme = pref;
  r.dataset.resolvedTheme = resolved;
  r.style.colorScheme = resolved;
})();
