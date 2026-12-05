import { useEffect, useState } from "react";

/** Laptop web search defaults to the list and map side by side. */
export const SPLIT_MAP_QUERY = "(min-width: 1024px)";

/** App look on large tablets and unfolded devices. */
export const APP_SPLIT_MAP_QUERY = "(min-width: 900px) and (min-height: 480px)";

/** Keep the server-rendered list independent of the map and respond to viewport changes. */
export function useSplitMap() {
  const [layout, setLayout] = useState<"list" | "app" | "laptop">("list");
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const root = document.documentElement;
    const web = window.matchMedia(SPLIT_MAP_QUERY);
    const app = window.matchMedia(APP_SPLIT_MAP_QUERY);
    const read = () => {
      const native =
        root.dataset.native === "1" ||
        root.dataset.runtime === "ios" ||
        root.dataset.runtime === "android";
      setLayout(
        !native && web.matches
          ? "laptop"
          : root.dataset.channel === "app" && app.matches
            ? "app"
            : "list",
      );
    };
    read();
    web.addEventListener("change", read);
    app.addEventListener("change", read);
    const observer = new MutationObserver(read);
    observer.observe(root, {
      attributes: true,
      attributeFilter: ["data-channel", "data-native", "data-runtime"],
    });
    return () => {
      web.removeEventListener("change", read);
      app.removeEventListener("change", read);
      observer.disconnect();
    };
  }, []);
  return layout;
}
