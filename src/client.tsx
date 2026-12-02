// This module configures Zod before later static schema construction.
// The real call below keeps that initialization in the production bundle.
import { installZodCsp } from "./lib/zod-csp";
// Eligible Sentry starts before the first React render.
import { instrumentationReady } from "./instrument.client";

import { StartClient } from "@tanstack/react-start/client";
import { StrictMode, startTransition } from "react";
import { hydrateRoot } from "react-dom/client";
import { installServerFnFetchGate } from "./lib/server-fn-client";
import { dropInjectedHeadScripts } from "./lib/hydration-prep";
import { ensureFrenchCopy } from "./lib/copy-runtime";
import { localeFromSearch, readLocaleCookie } from "./lib/locale-geo";
import { afterBrowserInstrumentation } from "./lib/sentry-browser-start";

installZodCsp();
installServerFnFetchGate();

function paint() {
  // public: the inline old-WebView guard (src/lib/old-webview-guard.ts) set
  // this. React must not hydrate: it would throw and clear its update screen.
  if ((window as Window & { __keOldEngine?: boolean }).__keOldEngine) return;
  // Before React reads the document: see lib/hydration-prep (React #418 on WebView 91).
  dropInjectedHeadScripts(document);
  startTransition(() => {
    hydrateRoot(
      document,
      <StrictMode>
        <StartClient />
      </StrictMode>,
      {
        // A hydration mismatch should never happen: say where. console.error, not
        // warn, because device logs and the emulator report keep errors only.
        onRecoverableError(error, info) {
          console.error(error);
          const stack = (info?.componentStack || "").split("\n").filter(Boolean).slice(0, 12).join(" < ");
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
