import { useRouterState } from "@tanstack/react-router";
import { HistoryBack } from "@/components/history-back";
import { logicalBackParent } from "@/lib/back-parent";
import { isMenuLeafPath } from "@/lib/menu-leaf";
import { isPublicBackTarget } from "@/lib/auth/auth-back";
import { isFrPath, stripLocalePrefix } from "@/lib/locale-path";
import { useCopy } from "@/lib/use-copy";
import { cn } from "@/lib/utils";

export function RouteBack({
  placement,
  city,
  province,
  marker,
  className,
}: {
  placement: "app" | "desktop" | "standalone";
  city?: string;
  province?: string;
  marker?: string;
  className?: string;
}) {
  const { pathname, search } = useRouterState({ select: (s) => s.location });
  const { t, locale } = useCopy();
  const parent = logicalBackParent({
    pathname, search, city, province,
    locale: isFrPath(pathname) ? "fr" : locale,
    website: placement === "desktop",
  });
  if (!parent) return null;

  const path = stripLocalePrefix(pathname);
  const menuLeaf = isMenuLeafPath(pathname);
  const routeMarker = path === "/login" ? "login-top-back"
    : path === "/provider" && search.desk === "requests" ? "requests-back"
    : path === "/menu" && search.section ? "menu-section-back"
    : path === "/menu" && search.screen === "earnings" ? "earnings-back"
    : path === "/menu" && search.screen === "insights" ? "insights-back"
    : path === "/menu" && search.screen === "payments" ? "payments-back"
    : menuLeaf ? "menu-leaf-back" : "route-back";
  return (
    <HistoryBack
      fallbackHref={parent.href}
      fallbackLabel={t(parent.labelKey)}
      fallbackAria={parent.labelKey === "back" && stripLocalePrefix(parent.href) === "/" ? t("backToHome") : parent.labelKey === "navMenu" ? t("backToMenu") : undefined}
      canUsePrevious={path === "/login" ? isPublicBackTarget : undefined}
      marker={marker ?? routeMarker}
      data-ke-auth-back={["/login", "/signup", "/parent/signup"].includes(path) ? "" : undefined}
      data-ke-menu-leaf-back={menuLeaf ? "" : undefined}
      className={cn(
        placement === "app" && "ke-app-back",
        placement === "desktop" && "ke-desktop-back ke-listing-backlink",
        className,
      )}
    />
  );
}

export function DesktopRouteBack({ city }: { city?: string }) {
  return <div className="ke-route-back-row ke-gutter mx-auto w-full max-w-6xl"><RouteBack placement="desktop" city={city} /></div>;
}
