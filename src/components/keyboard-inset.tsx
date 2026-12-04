import { useEffect } from "react";
import { isNative } from "@/lib/native";

/**
 * Keeps a focused field above the keyboard on iPhone and iPad, including
 * Split View. The web fallback uses the visual viewport. The native app
 * also listens to the Capacitor keyboard height.
 */
export function KeyboardInset() {
  useEffect(() => {
    const root = document.documentElement;
    const native = isNative();
    let nativeKeyboardHeight = 0;
    let nativeOpen = false;
    // Tallest viewport seen at this width: on Android the WebView itself shrinks
    // for the keyboard, so the visual-viewport gap stays 0 and needs this baseline.
    let baseline = { width: window.innerWidth, height: Math.max(window.innerHeight, window.visualViewport?.height ?? 0) };

    function typing(): boolean {
      const el = document.activeElement;
      if (!(el instanceof HTMLElement)) return false;
      if (el.isContentEditable) return true;
      if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
      return el instanceof HTMLInputElement && !["button", "checkbox", "radio", "range", "submit", "reset", "file", "color"].includes(el.type);
    }

    // Writes to <html> restyle the whole page, and the visual viewport fires on every
    // scroll. Write only when a value really changes (perf-budget, 4 Dec 2026: this
    // handler forced about 0.5 s of layout on /search).
    let lastPad = "";
    let lastHeight = "";
    function markKeyboard(open: boolean) {
      if (open) {
        if (root.dataset.keyboard !== "open") root.dataset.keyboard = "open";
      } else if (!nativeOpen && root.dataset.keyboard !== undefined) delete root.dataset.keyboard;
    }

    function pad(px: number) {
      const value = `${Math.max(0, Math.round(px))}px`;
      if (value === lastPad) return;
      lastPad = value;
      root.style.setProperty("--ke-keyboard", value);
    }

    function setViewportHeight(px: number) {
      const value = `${Math.max(0, Math.round(px))}px`;
      if (value === lastHeight) return;
      lastHeight = value;
      root.style.setProperty("--ke-viewport-height", value);
    }

    function reveal(target: EventTarget | null) {
      if (!(target instanceof HTMLElement)) return;
      if (!target.matches("input, textarea, select")) return;
      window.setTimeout(() => {
        target.scrollIntoView({ block: "center", inline: "nearest" });
      }, 60);
    }

    // Coalesce bursts (scroll fires many times a frame) into one read and write
    // per frame, and read just after that frame paints, when layout is already
    // clean, so the read never forces a layout of its own.
    let frame = 0;
    let afterPaint = 0;
    function onViewport() {
      if (frame || afterPaint) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        afterPaint = window.setTimeout(() => {
          afterPaint = 0;
          measureViewport();
        }, 0);
      });
    }

    function measureViewport() {
      const vv = window.visualViewport;
      // iOS resize:"body" sets an explicit pixel height without resizing dvh.
      // Use that measured space, rather than subtracting the keyboard twice
      // when Android or the browser has already resized its viewport.
      const bodyStyle = document.body.style.height;
      const bodyHeight = native && bodyStyle.endsWith("px") ? Number.parseFloat(bodyStyle) : Infinity;
      const height = Math.min(window.innerHeight, vv?.height ?? Infinity, bodyHeight > 0 ? bodyHeight : Infinity);
      setViewportHeight(height);
      const gap = window.innerHeight - (vv?.height ?? window.innerHeight) - (vv?.offsetTop ?? 0);
      pad(Math.max(nativeKeyboardHeight, gap));
      // Keyboard up (web and Android resize): the tab bar hides so it does not ride
      // on top of the keyboard and cover the form.
      const now = Math.min(window.innerHeight, vv?.height ?? window.innerHeight);
      if (Math.abs(window.innerWidth - baseline.width) >= 40) baseline = { width: window.innerWidth, height: now };
      else if (now > baseline.height) baseline = { ...baseline, height: now };
      markKeyboard(nativeOpen || (typing() && (gap > 120 || baseline.height - now > 150)));
    }

    // A fold or unfold with the keyboard up leaves the px height that
    // Keyboard resize:"body" wrote for the old screen. Clear it on a big width
    // change; the next keyboardWillShow writes a fresh one. Keyboard.resize
    // stays "body" (capacitor.config.ts) on every iPhone.
    let lastWidth = window.innerWidth;
    function onWindowResize() {
      const width = window.innerWidth;
      if (native && Math.abs(width - lastWidth) >= 120 && document.body.style.height.endsWith("px")) {
        document.body.style.height = "";
      }
      lastWidth = width;
      onViewport();
    }

    function onFocus(event: FocusEvent) {
      reveal(event.target);
      window.setTimeout(onViewport, 350);
    }
    function onBlur() {
      window.setTimeout(onViewport, 120);
    }

    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", onBlur);
    onViewport();
    window.addEventListener("resize", onWindowResize);
    window.visualViewport?.addEventListener("resize", onViewport);
    window.visualViewport?.addEventListener("scroll", onViewport);

    let cancelNative = () => {};
    const bodyObserver = native ? new MutationObserver(onViewport) : null;
    bodyObserver?.observe(document.body, { attributes: true, attributeFilter: ["style"] });
    if (native) {
      void import("@capacitor/keyboard")
        .then(({ Keyboard }) => {
          const shown = Keyboard.addListener("keyboardWillShow", (info) => {
            nativeKeyboardHeight = info.keyboardHeight || 0;
            nativeOpen = true;
            measureViewport();
            root.dataset.keyboard = "open";
          });
          const hidden = Keyboard.addListener("keyboardWillHide", () => {
            nativeKeyboardHeight = 0;
            nativeOpen = false;
            measureViewport();
            delete root.dataset.keyboard;
          });
          // Without the native plugin (a KidEase user agent in a plain browser, a test
          // run) addListener rejects. Handle it here so it is not an unhandled rejection.
          shown.catch(() => undefined);
          hidden.catch(() => undefined);
          cancelNative = () => {
            void shown.then((handle) => handle.remove()).catch(() => undefined);
            void hidden.then((handle) => handle.remove()).catch(() => undefined);
          };
        })
        .catch(() => undefined);
    }

    return () => {
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", onBlur);
      delete root.dataset.keyboard;
      window.removeEventListener("resize", onWindowResize);
      window.visualViewport?.removeEventListener("resize", onViewport);
      window.visualViewport?.removeEventListener("scroll", onViewport);
      cancelNative();
      bodyObserver?.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
      if (afterPaint) window.clearTimeout(afterPaint);
      root.style.removeProperty("--ke-keyboard");
      root.style.removeProperty("--ke-viewport-height");
    };
  }, []);

  return null;
}
