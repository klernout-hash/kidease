export const daycareHeaderWidths = [1024, 1248, 1280, 1440, 1512];

// Runs in the browser against both the CSS fixture and the rendered daycare desk.
export function daycareHeaderGeometry() {
  const header = document.querySelector("header.ke-site-header");
  const tabs = document.querySelector('[data-ke="app-tab-bar"][data-website-tabs] > div');
  const messages = tabs?.querySelector('[data-nav="messages"]');
  const icon = messages?.querySelector("svg");
  const badge = messages?.querySelector('[data-ke="tab-web-badge"]');
  const label = messages?.lastElementChild?.firstChild;
  if (!header || !tabs || !icon || !badge || label?.nodeType !== Node.TEXT_NODE) return null;

  const box = (el) => el.getBoundingClientRect();
  const centre = (rect) => (rect.left + rect.right) / 2;
  const intersects = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  const labelRange = document.createRange();
  labelRange.selectNodeContents(label);
  const badgeBox = box(badge);
  const logo = header.querySelector('[data-ke="header-logo"]');
  const bell = header.querySelector('[data-ke="notification-bell"]');
  return {
    offset: Math.abs(centre(box(tabs)) - centre(box(header))),
    clearsSides: Boolean(logo && bell && box(logo).right <= box(tabs).left && box(tabs).right <= box(bell).left),
    count: badgeBox.width > 0 && badgeBox.height > 0 ? badge.textContent.trim() : "",
    overlapsIcon: intersects(badgeBox, box(icon)),
    overlapsLabel: intersects(badgeBox, box(labelRange)),
  };
}
