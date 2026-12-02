import { isNative, nativePlatform } from "./native.ts";
import { hasNativeBridge } from "./native-plugin.ts";

export type AndroidBackDecision = "back" | "exit" | "ignore";

/** Home is the only place Android may leave the app. Every other screen goes back. */
export function androidBackDecision(input: {
  platform: string;
  path: string;
  canGoBack: boolean;
}): AndroidBackDecision {
  if (input.platform !== "android") return "ignore";
  const path = (input.path.split("?")[0] || "/").replace(/\/+$/, "") || "/";
  const home = path === "/" || path === "/fr";
  if (!home || input.canGoBack) return "back";
  return "exit";
}

/** Hardware back on Android only. iOS has no system back button. */
export async function bindAndroidBack(onBack: (canGoBack: boolean) => void, onExit: () => void): Promise<() => void> {
  if (!isNative() || !hasNativeBridge() || nativePlatform() !== "android") return () => {};
  const { App } = await import("@capacitor/app");
  const handle = await App.addListener("backButton", ({ canGoBack }) => {
    // Native <dialog> sheets already use a history entry. Managed overlays
    // can consume Escape before Android falls back to history or exits.
    if (!document.querySelector("dialog[open]")) {
      const escape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
      if (!document.dispatchEvent(escape)) return;
    }
    const decision = androidBackDecision({
      platform: "android",
      path: window.location.pathname,
      canGoBack: Boolean(canGoBack),
    });
    if (decision === "exit") onExit();
    else if (decision === "back") onBack(Boolean(canGoBack));
  });
  return () => {
    void handle.remove();
  };
}
