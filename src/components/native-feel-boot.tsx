import { useEffect } from "react";
import { isNative } from "@/lib/native";
import { dynamicTypeScale, uiPlatform, UI_PLATFORM_ATTR } from "@/lib/ui-platform";

/**
 * Phone-native settings that need the live document:
 * - html[data-ui-platform]: set by public/ui-platform-boot.js before paint;
 *   filled in here if a cached page missed the boot script.
 * - iOS Dynamic Type: the iPhone app follows Settings > Display > Text Size.
 *   The default size changes nothing. Read again when the app comes back,
 *   since that is when someone has just changed the setting.
 * Android font scale needs the next store build (WebView textZoom), see
 * docs/native-feel.md.
 */
const PROBE_FLOOR_PX = 9;

export function NativeFeelBoot() {
  useEffect(() => {
    const root = document.documentElement;
    if (!root.dataset[UI_PLATFORM_ATTR]) root.dataset[UI_PLATFORM_ATTR] = uiPlatform();
    if (!isNative() || root.dataset[UI_PLATFORM_ATTR] !== "ios") return;

    const probe = document.createElement("span");
    probe.setAttribute("aria-hidden", "true");
    // The 1px comes first: where the engine knows `-apple-system-body` the shorthand
    // replaces it with the Dynamic Type size; where it does not, 1px stays and tells us so.
    probe.style.cssText = "position:absolute;visibility:hidden;pointer-events:none;font-size:1px;font:-apple-system-body;";
    probe.textContent = "A";

    function read() {
      document.body.appendChild(probe);
      const px = Number.parseFloat(window.getComputedStyle(probe).fontSize);
      probe.remove();
      // No real Dynamic Type size is under 9px (the smallest body size is 14pt). A reading
      // that small means the engine ignored the probe, so text keeps its normal size.
      const scale = px >= PROBE_FLOOR_PX ? dynamicTypeScale(px) : 1;
      if (scale === 1) {
        delete root.dataset.typeScale;
        root.style.removeProperty("--ke-type-scale");
      } else {
        root.dataset.typeScale = String(scale);
        root.style.setProperty("--ke-type-scale", String(scale));
      }
    }

    read();
    const onVisible = () => {
      if (!document.hidden) read();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);
  return null;
}
