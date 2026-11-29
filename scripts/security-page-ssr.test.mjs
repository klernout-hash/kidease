import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import * as React from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { renderToString } from "react-dom/server";

// SEC-04 step 1: /security, /trust and the /fr pages read their flags in the
// route loader, so the server HTML already holds the facts (no client effect).

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const HONEST_EN = "KidEase does not claim a security certification.";
const HONEST_FR = "KidEase ne revendique aucune certification de sécurité.";

/** Compile the real SecurityPage and stub only its imports (Link, Button, server fns). */
function loadSecurityPage() {
  const source = read("src/components/security-page.tsx");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const stubs = {
    react: React,
    "react/jsx-runtime": jsxRuntime,
    "@tanstack/react-router": { Link: ({ to, children, ...rest }) => React.createElement("a", { href: to, ...rest }, children) },
    "@/components/ui/button": { Button: (props) => React.createElement("button", props) },
    "@/lib/server/privacy-request": {
      createPrivacyRequest: () => {
        throw new Error("not during render");
      },
    },
  };
  const module = { exports: {} };
  const require = (name) => {
    if (!(name in stubs)) throw new Error(`Unexpected import in security-page.tsx: ${name}`);
    return stubs[name];
  };
  vm.runInNewContext(outputText, { module, exports: module.exports, require });
  return module.exports.SecurityPage;
}

const SecurityPage = loadSecurityPage();
const html = (locale, flags) => renderToString(React.createElement(SecurityPage, { locale, flags }));

test("server HTML for /security and /fr/security holds the honest certification line", () => {
  const en = html("en", { security: true, privacy: false });
  const fr = html("fr", { security: true, privacy: false });
  assert.ok(en.includes(HONEST_EN), "EN facts render on the server");
  assert.ok(en.includes("Pages are served over HTTPS."));
  assert.ok(fr.includes(HONEST_FR), "FR facts render on the server");
  assert.ok(fr.includes("Sécurité"));
  assert.ok(!fr.includes(HONEST_EN), "no English on the French page");
});

test("flag off keeps today's honest off-state with no claims", () => {
  const en = html("en", { security: false, privacy: false });
  const fr = html("fr", { security: false, privacy: false });
  assert.ok(en.includes("This page is closed. The privacy policy is here."));
  assert.ok(fr.includes("Cette page est fermée. La politique de confidentialité est ici."));
  assert.ok(!en.includes("HTTPS") && !fr.includes("HTTPS"));
  assert.ok(!en.includes('data-ke="privacy-request"'));
  assert.ok(html("en", { security: true, privacy: true }).includes('data-ke="privacy-request"'));
});

test("all four routes read the flags in a loader, not a client effect", () => {
  const page = read("src/components/security-page.tsx");
  assert.doesNotMatch(page, /useEffect|securityPageFlag/);
  for (const route of ["security", "trust", "fr.security", "fr.trust"]) {
    const text = read(`src/routes/${route}.tsx`);
    assert.match(text, /loader: \(\) => loadSecurityPageFlags\(\)/, route);
    assert.match(text, /Route\.useLoaderData\(\)/, route);
    assert.match(text, /flags=\{flags\}/, route);
  }
  const loader = read("src/lib/security-page-loader.ts");
  assert.match(loader, /securityPageFlag\(\)/);
  assert.match(loader, /catch \{\n\s+return SECURITY_PAGE_OFF;/, "a failed flag read falls back to the off-state");
});
