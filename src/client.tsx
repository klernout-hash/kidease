// This module configures Zod before later static schema construction.
// The real call below keeps that initialization in the production bundle.
import { installZodCsp } from "./lib/zod-csp";
// Eligible Sentry starts before the first React render.
import { instrumentationReady } from "./instrument.client";

import { StartClient } from "@tanstack/react-start/client";
import { StrictMode, startTransition } from "react";
import { hydrateRoot } from "react-dom/client";
import { installServerFnFetchGate } from "./lib/server-fn-client";
import { ensureFrenchCopy } from "./lib/copy-runtime";
import { localeFromSearch, readLocaleCookie } from "./lib/locale-geo";
import { afterBrowserInstrumentation } from "./lib/sentry-browser-start";

installZodCsp();
installServerFnFetchGate();

function paint() {
  // public: the inline old-WebView guard (src/lib/old-webview-guard.ts) set
  // this. React must not hydrate: it would throw and clear its update screen.
  if ((window as Window & { __keOldEngine?: boolean }).__keOldEngine) return;
  // DIAGNOSTIC (not for merge): the document's head and body shape just before hydration.
  const shape = (el: Element | null) =>
    Array.from(el?.children ?? [])
      .map((e) => {
        const tag = e.tagName.toLowerCase();
        const mark = e.getAttribute("src") || e.getAttribute("href") || e.getAttribute("name") || e.getAttribute("property") || e.id || e.getAttribute("type") || "";
        return mark ? `${tag}[${mark.slice(0, 40)}]` : tag;
      })
      .join(" ");
  console.error(`[ke-shape] ${window.location.pathname} HEAD ${shape(document.head)} || BODY ${shape(document.body).slice(0, 400)} || HTMLKIDS ${shape(document.documentElement)}`);
  startTransition(() => {
    hydrateRoot(
      document,
      <StrictMode>
        <StartClient />
      </StrictMode>,
      {
        // React #418 on Android 12 / WebView 91 only: say where. The component
        // stack (minified names, but the shape) shows in logcat and the console.
        onRecoverableError(error, info) {
          console.error(error);
          const stack = (info?.componentStack || "").split("\n").filter(Boolean).slice(0, 24).join(" < ");
          // console.error, not warn: the device logs and the emulator report keep errors only.
          console.error(`[ke-hydration] ${window.location.pathname} ${stack || "(no component stack)"}`);
        },
      },
    );
  });
}

const path = window.location.pathname;
function savedFrench(): boolean {
  if (readLocaleCookie(document.cookie) === "fr") return true;
  try {
    return window.localStorage.getItem("kidease-locale") === "fr";
  } catch {
    return false;
  }
}
// SSR has already rendered its chosen copy. In particular, private desk links
// use ?lang=fr without a /fr path or a saved language change.
const french =
  localeFromSearch(window.location.search) === "fr" ||
  /^fr(?:-|$)/i.test(document.documentElement.lang) ||
  path === "/fr" ||
  path.startsWith("/fr/") ||
  savedFrench();
const copyReady = french ? ensureFrenchCopy() : null;
const ready = copyReady ? Promise.all([instrumentationReady, copyReady]) : instrumentationReady;
afterBrowserInstrumentation(ready, paint);
