import { useEffect } from "react";
import { Navigate, useRouterState } from "@tanstack/react-router";
import { EmptyState } from "@/components/empty-state";
import { useRoleChrome } from "@/components/role-chrome";
import { Shell } from "@/components/shell";
import { useCopy } from "@/lib/use-copy";
import { localePath } from "@/lib/locale-path";

export function PageNotFound({
  title,
  body,
  action,
  actionTo,
}: {
  title?: string;
  body?: string;
  action?: string;
  actionTo?: string;
}) {
  const { t, locale } = useCopy();
  const heading = title ?? t("pageNotFoundTitle");
  useEffect(() => {
    document.title = `${heading} · KidEase`;
  }, [heading]);
  return (
    <Shell>
      <main className="ke-gutter mx-auto w-full max-w-none py-16" data-ke="page-not-found">
        <EmptyState
          titleAs="h1"
          title={heading}
          body={body ?? t("pageNotFoundBody")}
          action={action ?? t("notFoundExplore")}
          actionTo={actionTo ?? localePath("/search", locale)}
          secondary={t("notFoundHome")}
          secondaryTo={localePath("/", locale)}
        />
      </main>
    </Shell>
  );
}

export function ListingNotFoundPage() {
  const { t } = useCopy();
  return <PageNotFound title={t("listingNotFoundTitle")} body={t("listingNotFoundBody")} />;
}

/** Off-scope `/daycare/city/:slug`: not the Winnipeg search page. */
export function CityHubNotFoundPage() {
  const { t } = useCopy();
  return <PageNotFound title={t("cityHubNotFoundTitle")} body={t("cityHubNotFoundBody")} />;
}

/** /admissions is not a page. Leave that URL for the desk that holds requests. */
export function AdmissionsForward() {
  const chrome = useRoleChrome();
  const path = useRouterState({ select: (state) => state.location.pathname });
  const french = path === "/fr/admissions" || path.startsWith("/fr/");
  if (chrome.pending) {
    return (
      <p className="ke-gutter mx-auto max-w-lg py-16 text-sm text-muted">
        {french ? "Ouverture de votre bureau…" : "Opening your desk…"}
      </p>
    );
  }
  if (chrome.role === "provider") {
    return <Navigate to={french ? "/fr/provider" : "/provider"} search={{ desk: "requests" }} replace />;
  }
  if (chrome.signedIn) {
    return <Navigate to={french ? "/fr/parent" : "/parent"} search={{ tab: "waitlists" }} replace />;
  }
  return (
    <Navigate
      to={french ? "/fr/login" : "/login"}
      search={{ intent: "in", next: french ? "/fr/admissions" : "/admissions" }}
      replace
    />
  );
}

/** Router defaultNotFoundComponent: ignore TanStack's unused route props. */
export function DefaultNotFound() {
  const path = useRouterState({ select: (state) => state.location.pathname });
  if (path === "/admissions" || path === "/fr/admissions") return <AdmissionsForward />;
  if (path === "/gov" || path.startsWith("/gov/") || path === "/fr/gov" || path.startsWith("/fr/gov/")) {
    return <GovDeskUnavailable locale={path.startsWith("/fr/") ? "fr" : "en"} />;
  }
  return <PageNotFound />;
}

/**
 * One screen for every unknown or unbuilt /gov/* page, in EN and FR (gov desk test #31).
 * No silent redirect: the official sees the page is not ready and has one way back.
 */
export function GovDeskUnavailable({ locale }: { locale: "en" | "fr" }) {
  const french = locale === "fr";
  return (
    <PageNotFound
      title={french ? "Cette page du bureau n’est pas encore offerte" : "This desk page isn’t available yet"}
      body={french ? "Retournez à l’aperçu du bureau gouvernemental." : "Go back to the government overview."}
      action={french ? "Retour au bureau" : "Back to the desk"}
      actionTo={french ? "/fr/gov" : "/gov"}
    />
  );
}
