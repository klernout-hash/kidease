import { useSyncExternalStore } from "react";
import { isNative } from "@/lib/native";

/**
 * The website on a laptop: a mouse and a window 1024 wide or more. Same test as the
 * header tab links in styles.css. The server and the first client render say false,
 * so phones and tablets never see a different first paint.
 */
export const WEBSITE_LAYOUT_QUERY = "(min-width: 1024px) and (hover: hover) and (pointer: fine)";

function subscribe(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => undefined;
  const media = window.matchMedia(WEBSITE_LAYOUT_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function snapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return !isNative() && window.matchMedia(WEBSITE_LAYOUT_QUERY).matches;
}

export function useWebsiteLayout(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}
