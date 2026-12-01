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
import { isExtraLocale, loadExtraCopy } from "./lib/extra-copy";
import { localeFromTag } from "./lib/languages";
import { afterBrowserInstrumentation } from "./lib/sentry-browser-start";

installZodCsp();
installServerFnFetchGate();

function paint() {
  startTransition(() => {
    hydrateRoot(
      document,
      <StrictMode>
        <StartClient />
      </StrictMode>,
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
// The server can also render a shipped extra language (a saved choice, or the
// India first-visit default). Load that pack before hydrating so the first
// client render matches the server's copy instead of flashing English.
const served = french ? null : localeFromTag(document.documentElement.lang);
const extraReady = served && isExtraLocale(served) ? loadExtraCopy(served).catch(() => undefined) : null;
const copyReady = french ? ensureFrenchCopy() : extraReady;
const ready = copyReady ? Promise.all([instrumentationReady, copyReady]) : instrumentationReady;
afterBrowserInstrumentation(ready, paint);
