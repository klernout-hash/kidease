/* Clean look preview. Today's look stays the default. Open any page with ?look=clean
   to try the new look on this device, and ?look=classic to go back. */
(function () {
  try {
    var KEY = "kidease-look";
    var DEFAULT_LOOK = "classic";
    var asked = /[?&]look=(clean|classic)(?:&|#|$)/.exec(window.location.search || "");
    var look = asked ? asked[1] : null;
    try {
      if (look) window.localStorage.setItem(KEY, look);
      else look = window.localStorage.getItem(KEY);
    } catch {
      /* private mode: the choice lasts for this page only */
    }
    if (look !== "clean" && look !== "classic") look = DEFAULT_LOOK;
    if (look === "clean") document.documentElement.dataset.look = "clean";
  } catch {
    /* keep today's look */
  }
})();

/* "Use my location" prompt (src/lib/location-prompt.ts). The server draws the prompt when
   its place is only a guess. Before first paint, hide it on a device that already picked
   a place or said "not now", so the rows under it never move. Keep the two key names and
   shapes in step with src/lib/geo.ts (kidease-origin) and src/lib/location-prompt.ts. */
(function () {
  try {
    var off = false;
    try {
      var place = JSON.parse(window.localStorage.getItem("kidease-origin") || "null");
      if (place && place.v === 2 && place.chosen === true) off = true;
      var later = JSON.parse(window.localStorage.getItem("kidease-place-prompt") || "null");
      if (later && typeof later.until === "number" && later.until > Date.now()) off = true;
    } catch {
      /* storage blocked or unreadable: the prompt may show */
    }
    if (off) document.documentElement.dataset.placePrompt = "off";
  } catch {
    /* the prompt may show */
  }
})();
