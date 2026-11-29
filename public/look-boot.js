/* One look for every device (N-47): the clean look. The old per-device setting
   (localStorage "kidease-look", ?look=classic or ?look=clean) is ignored safely:
   any stored or unknown value still gets the one look, and nothing is written. */
(function () {
  try {
    document.documentElement.dataset.look = "clean";
  } catch {
    /* the server already rendered data-look="clean" */
  }
})();
