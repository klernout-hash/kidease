import { useEffect, useState } from "react";

/** A window spanning two side-by-side displays. */
const SPANNED_MAP_QUERY = "(horizontal-viewport-segments: 2)";

/** Laptop web search defaults to the list and map side by side. */
export const SPLIT_MAP_QUERY = "(min-width: 1024px)";

/** App look on large tablets and unfolded devices. */
export const APP_SPLIT_MAP_QUERY = "(min-width: 900px) and (min-height: 480px)";

/** Keep the server-rendered list independent of the map and respond to viewport changes. */
export function useSplitMap() {
  const [layout, setLayout] = useState<"list" | "app" | "laptop" | "spanned">("list");
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const root = document.documentElement;
    const spanned = window.matchMedia(SPANNED_MAP_QUERY);
    const web = window.matchMedia(SPLIT_MAP_QUERY);
    const app = window.matchMedia(APP_SPLIT_MAP_QUERY);
    const read = () => {
      const native = root.dataset.native === "1" || root.dataset.runtime === "ios" || root.dataset.runtime === "android";
      setLayout(spanned.matches ? "spanned" : !native && web.matches ? "laptop" : root.dataset.channel === "app" && app.matches ? "app" : "list");
    };
    read();
    spanned.addEventListener("change", read);
    web.addEventListener("change", read);
    app.addEventListener("change", read);
    const observer = new MutationObserver(read);
    observer.observe(root, { attributes: true, attributeFilter: ["data-channel", "data-native", "data-runtime"] });
    return () => {
      spanned.removeEventListener("change", read);
      web.removeEventListener("change", read);
      app.removeEventListener("change", read);
      observer.disconnect();
    };
  }, []);
  return layout;
}
