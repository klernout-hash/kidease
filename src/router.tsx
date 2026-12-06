import { createRouter } from "@tanstack/react-router";
import { AppErrorComponent } from "@/lib/error-component";
import { DefaultNotFound } from "@/components/page-not-found";
import { routeTree } from "./routeTree.gen";
import { publicFrenchPath, routeFrenchPath, stripLocalePrefix } from "@/lib/locale-path";

export function getRouter() {
  return createRouter({
    routeTree,
    scrollRestoration: ({ location }) => stripLocalePrefix(location.pathname) === "/search",
    defaultErrorComponent: AppErrorComponent,
    defaultNotFoundComponent: DefaultNotFound,
    // French addresses: people see /fr/recherche; the route is /fr/search.
    rewrite: {
      input: ({ url }) => {
        const route = routeFrenchPath(url.pathname);
        if (route === url.pathname) return undefined;
        const next = new URL(url.href);
        next.pathname = route;
        return next;
      },
      output: ({ url }) => {
        const shown = publicFrenchPath(url.pathname);
        if (shown === url.pathname) return undefined;
        const next = new URL(url.href);
        next.pathname = shown;
        return next;
      },
    },
  });
}
