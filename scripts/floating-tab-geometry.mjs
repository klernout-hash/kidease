// Passed directly to page.evaluate, so all browser-side inputs are explicit.
export function floatingTabProblems({ safe = {}, android = false, required = true } = {}) {
  const nav = document.querySelector('[data-ke="app-tab-bar"]');
  const capsule = nav?.firstElementChild;
  if (!nav || !capsule || getComputedStyle(nav).display === "none") {
    return required ? ["floating tab bar missing or hidden"] : [];
  }

  const problems = [];
  const box = capsule.getBoundingClientRect();
  const leftInset = Math.max(12, safe.left ?? 0);
  const rightInset = Math.max(12, safe.right ?? 0);
  const available = innerWidth - leftInset - rightInset;
  const width = Math.min(available, 560);
  const left = leftInset + (available - width) / 2;
  const height = android ? 72 : 64;
  const bottom = Math.max(14, (safe.bottom ?? 0) - 6);
  const actualBottom = innerHeight - box.bottom;

  if (getComputedStyle(nav).position !== "fixed" || box.top < 0 || Math.abs(actualBottom - bottom) > 2) {
    problems.push(`tab bottom inset ${actualBottom.toFixed(1)}px (expected ${bottom}px)`);
  }
  if (Math.abs(box.width - width) > 2 || Math.abs(box.left - left) > 2) {
    problems.push(`tab width/left ${box.width.toFixed(1)}/${box.left.toFixed(1)}px (expected ${width}/${left}px)`);
  }
  if (Math.abs(box.height - height) > 2) {
    problems.push(`tab height ${box.height.toFixed(1)}px (expected ${height}px)`);
  }

  const status = document.querySelector('[data-ke="live-status-card"]');
  if (status?.getClientRects().length && status.getBoundingClientRect().bottom > box.top + 1) {
    problems.push("live status overlaps the floating tabs");
  }
  return problems;
}
