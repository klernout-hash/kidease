import { Link, useRouterState } from "@tanstack/react-router";
import {
  Banknote,
  Building2,
  CalendarCheck,
  Check,
  Heart,
  MessageSquare,
  Star,
  Wallet,
} from "lucide-react";
import { tabInitials } from "@/components/app-tab-bar";
import { LiveStatusCard, useQuickActions } from "@/components/live-status-card";
import { useSessionDesks } from "@/components/session-desks";
import { attentionForItem } from "@/lib/attention";
import { inboxListPath, menuDeskPath, parentDeskPath, providerDeskPath } from "@/lib/desk-nav";
import { localePath } from "@/lib/locale-path";
import { accountTiles, quickActionCopy } from "@/lib/quick-actions";
import { useCopy } from "@/lib/use-copy";

export function AccountHeaderTiles({
  role,
  name,
  city,
}: {
  role: "parent" | "provider";
  name: string;
  city?: string | null;
}) {
  const { locale } = useCopy();
  const fr = locale === "fr";
  const copy = quickActionCopy[fr ? "fr" : "en"];
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { session } = useSessionDesks();
  const provider = role === "provider";
  const { data, zone } = useQuickActions(role);
  const centre = data?.centre;
  const displayName = centre?.name || name;
  const rating = centre && centre.count > 0 ? { value: centre.rating, count: centre.count } : null;
  const verified = provider ? centre?.verified : data?.emailVerified;
  const routes = {
    messages: {
      icon: MessageSquare,
      to: inboxListPath(pathname),
      search: { view: provider ? "centre" : "family" },
    },
    tours: {
      icon: CalendarCheck,
      to: provider ? providerDeskPath(pathname) : parentDeskPath(pathname),
      search: provider
        ? ({ desk: session?.hostListing ? "calendar" : "tours" } as const)
        : ({ tab: "tours" } as const),
    },
    saved: { icon: Heart, to: parentDeskPath(pathname), search: { tab: "saved" } },
    wallet: { icon: Wallet, to: localePath("/account", locale), search: { section: "wallet" } },
    listing: { icon: Building2, to: providerDeskPath(pathname), search: { desk: "listings" } },
    earnings: { icon: Banknote, to: menuDeskPath(pathname), search: { screen: "earnings" } },
  } as const;
  return (
    <section
      data-ke="account-header-tiles"
      className="ke-account-tiles"
      aria-label={fr ? "Votre compte" : "Your account"}
    >
      <header className="ke-account-who">
        <div className="min-w-0">
          <h1>{displayName}</h1>
          {!provider || rating || verified ? (
            <div className="ke-account-meta">
              {!provider ? <span>{[copy.parent, city].filter(Boolean).join(" · ")}</span> : null}
              {provider && rating ? (
                <span className="inline-flex items-center gap-1">
                  <Star size={15} fill="currentColor" aria-hidden />
                  <strong>{rating.value.toLocaleString(fr ? "fr-CA" : "en-CA")}</strong>
                  {fr
                    ? `(${rating.count} avis)`
                    : `(${rating.count} ${rating.count === 1 ? "review" : "reviews"})`}
                </span>
              ) : null}
              {verified ? (
                <span className="ke-account-verified">
                  <Check size={15} aria-hidden />
                  {copy.verified}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
        <span className="ke-account-avatar" aria-hidden>
          {tabInitials(displayName)}
        </span>
      </header>
      <div className="ke-account-grid">
        {accountTiles[role].map((tile) => {
          const { icon: Icon, to, search } = routes[tile];
          const unread =
            (tile === "messages" || tile === "tours") &&
            attentionForItem(session?.attention, tile === "messages" ? "messages" : "bookings") > 0;
          return (
            <Link key={tile} to={to} search={search} className="ke-account-tile touch-manipulation">
              <Icon size={30} strokeWidth={1.6} aria-hidden />
              {copy[tile]}
              {unread ? (
                <span className="ke-tile-dot">
                  <span className="sr-only">{fr ? "Nouveauté" : "New activity"}</span>
                </span>
              ) : null}
            </Link>
          );
        })}
      </div>
      <LiveStatusCard status={data?.status} zone={zone} provider={provider} />
    </section>
  );
}
