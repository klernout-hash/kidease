import { useEffect, useRef, type ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { DeskPage } from "@/components/desk-kit";
import { Shell } from "@/components/shell";
import { DeskMenuProvider } from "@/components/desk-menu";
import { DeskSwitcher, useSessionDesks } from "@/components/desk-switcher";
import { showDeskSwitcher } from "@/lib/desks";
import { DESK_META, visibleDeskNav, type DeskId, type DeskItem } from "@/lib/desk-nav";
import { LanguageSelect } from "@/components/language-select";
import { useCopy } from "@/lib/use-copy";
import { cn } from "@/lib/utils";
import { useRoleChrome } from "@/components/role-chrome";
import { useInNativeShell } from "@/lib/use-native-shell";
import { upgradeNavLabel } from "@/lib/role-access";

function planNavItem(item: DeskItem, paid: boolean): DeskItem {
  if (item.id !== "subscription" && item.id !== "upgrade") return item;
  return {
    ...item,
    label: upgradeNavLabel(paid),
    labelKey: paid ? "navMyPlan" : "navUpgrade",
    hint: undefined,
    hintKey: undefined,
  };
}

export function DeskShell({
  desk,
  active,
  onSelect,
  children,
  wide,
  headingMode = "page",
  pageClassName,
  fitViewport = false,
  roomy = false,
}: {
  desk: DeskId;
  active: string;
  onSelect: (id: string) => void;
  children: ReactNode;
  wide?: boolean;
  /** Aside label when the page already has its own h1, such as Your centres. */
  headingMode?: "page" | "aside";
  pageClassName?: string;
  fitViewport?: boolean;
  /** Requests and Earnings: no compact squeeze (.ke-dense); the page draws its own roomy column. */
  roomy?: boolean;
}) {
  const meta = DESK_META[desk];
  const { t } = useCopy();
  const { session, ready: sessionReady } = useSessionDesks();
  const centreRolePending = desk === "daycare" && !session;
  const chrome = useRoleChrome();
  const nativeShell = useInNativeShell();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const opts = {
    providerSubscriptions: session?.providerSubscriptions,
    showPayCtas: session?.showPayCtas,
    subscriptionsEnabled: nativeShell ? false : chrome.subscriptionsEnabled,
    centreOwner: session?.centreOwner,
    centreRolePending,
    centreLinked: session?.centreLinked,
    centreGrants: session?.centreGrants,
    centreCanInvite: session?.centreCanInvite,
    centreRole: session?.centreRole,
    curriculumPack: session?.curriculumPack,
    coparentLink: session?.coparentLink,
    coparentEmail: session?.coparentEmail,
    staffTimesheets: session?.staffTimesheets,
    providerPayroll: session?.providerPayroll,
    providerBooks: session?.providerBooks,
    centreTools: session?.centreTools,
    familyVault: session?.familyVault,
    careDesk: session?.careDesk,
    tourCalendar: session?.tourCalendar,
    hostListing: session?.hostListing,
    providerInsights: session?.providerInsights,
    leadTracker: session?.leadTracker,
    topRated: session?.topRated,
    liveSupport: session?.liveSupport,
  };
  const labelPlan = (item: DeskItem) => {
    const planned = planNavItem(item, chrome.paid);
    if (planned.id === "saved" && !chrome.subscriptionsEnabled) {
      return { ...planned, hint: undefined, hintKey: "deskNavShortlistOpenHint" as const };
    }
    return planned;
  };
  const allItems = visibleDeskNav(desk, opts).map(labelPlan);
  const staffViewer = session?.centreRole === "staff" || session?.centreRole === "read_only";
  const eyebrow = desk === "daycare" && staffViewer
    ? t("staffDeskEyebrow")
    : meta.eyebrowKey ? t(meta.eyebrowKey) : meta.eyebrow;
  const title = desk === "daycare" && staffViewer
    ? t("staffDeskTitle")
    : meta.titleKey ? t(meta.titleKey) : meta.title;
  const Heading = headingMode === "aside" ? "p" : "h1";
  // Desk content is the page's main landmark. Some desk screens render their
  // own <main>; only mark this wrapper when there is none, so there is never two.
  const contentRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const mark = () => {
      const own = el.querySelector("main, [role='main']:not([data-ke='desk-content'])");
      if (own) el.removeAttribute("role");
      else el.setAttribute("role", "main");
    };
    mark();
    const observer = new MutationObserver(mark);
    observer.observe(el, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  const showSwitcher = Boolean(session && showDeskSwitcher(session.desks, session.role, session.email));

  return (
    <DeskMenuProvider value={{ desk, items: allItems, active, pathname, onSelect }}>
      <Shell fitViewport={fitViewport} pageClassName={pageClassName}>
        <DeskPage
          data-layout={wide ? "wide" : "desk"}
          className={cn(
            roomy ? "ke-roomy" : "ke-dense",
            "mx-auto flex min-w-0 flex-col gap-3 py-2 md:py-3",
            desk === "admin" && "ke-admin-wrap",
            fitViewport && "min-h-0 w-full flex-1",
          )}
        >
          <div
            data-ke="desk-layout"
            className={cn("flex w-full min-w-0 flex-col gap-3", fitViewport && "min-h-0 flex-1")}
          >
            <aside
              className={cn(
                "app-wide:w-52 md:overflow-y-auto ke-desk-scroll-nav md:sticky",
                fitViewport && "shrink-0",
              )}
            >
              <p className="hidden text-[11px] font-medium text-subtle md:block">{eyebrow}</p>
              <Heading className={cn("font-display text-[1.2rem] leading-tight md:mt-0.5", headingMode === "aside" && "max-md:sr-only")}>{title}</Heading>
              {desk === "admin" ? (
                <div className="mt-2" data-ke="admin-language">
                  <LanguageSelect pill />
                </div>
              ) : null}
              {showSwitcher ? (
                <div className="mt-2 hidden md:block" data-ke="desk-switcher-slot">
                  <DeskSwitcher />
                </div>
              ) : null}
              {centreRolePending && !sessionReady ? (
                <div className="ke-skel mt-2 hidden h-11 rounded-xl md:block" aria-hidden="true" />
              ) : null}
              {/* Desk tools live on the Menu tab. A second column is the old chrome. */}
            </aside>
            <div className={cn("min-w-0 flex-1", fitViewport && "flex min-h-0 flex-col")} ref={contentRef} data-ke="desk-content">{children}</div>
          </div>
        </DeskPage>
      </Shell>
    </DeskMenuProvider>
  );
}
