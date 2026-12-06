import "./quick-actions.css";
import { Link, useRouterState } from "@tanstack/react-router";
import { ArrowRight, CalendarCheck, MessageSquare, Ticket } from "lucide-react";
import { useEffect, useState } from "react";
import { loadQuickActions } from "@/lib/server/quick-actions";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { SESSION_DESKS_REFRESH, useSessionDesks } from "@/components/session-desks";
import { useRoleChrome } from "@/components/role-chrome";
import { dedupedQuery, pollBackoffMs } from "@/lib/fn-query";
import { inboxListPath, parentDeskPath, providerDeskPath } from "@/lib/desk-nav";
import { formatInViewerZone } from "@/lib/time-zone";
import { useViewerTimeZone } from "@/lib/time-zone-sync";
import { useCopy } from "@/lib/use-copy";

type QuickActions = NonNullable<Awaited<ReturnType<typeof loadQuickActions>>>;
const REFRESH_MS = 90_000;

export function useQuickActions(role: "parent" | "provider", enabled = true) {
  const { user } = useCurrentUserState();
  const chrome = useRoleChrome();
  const zone = useViewerTimeZone() ?? "America/Winnipeg";
  const id = enabled && !chrome.guestView ? user?.id : undefined;
  const key = id ? `quick-actions:${id}:${role}:${zone}` : null;
  const [result, setResult] = useState<{ key: string; value: QuickActions | null }>();
  useEffect(() => {
    if (!key) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let failures = 0;
    let pending = false;
    async function read(fresh = false) {
      if (!active || !key || pending) return;
      if (document.visibilityState === "visible") {
        pending = true;
        try {
          const value = await dedupedQuery(
            key,
            REFRESH_MS,
            () => loadQuickActions({ data: { role, zone } }),
            fresh ? { fresh } : undefined,
          );
          if (!active) return;
          setResult({ key, value });
          failures = 0;
        } catch {
          failures += 1;
        } finally {
          pending = false;
        }
      }
      if (active)
        timer = setTimeout(
          () => void read(),
          failures ? pollBackoffMs(failures, REFRESH_MS) : REFRESH_MS,
        );
    }
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      clearTimeout(timer);
      void read();
    };
    const onAttention = () => {
      clearTimeout(timer);
      void read(true);
    };
    void read();
    window.addEventListener(SESSION_DESKS_REFRESH, onAttention);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener(SESSION_DESKS_REFRESH, onAttention);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [key, role, zone]);

  return { data: result?.key === key ? (result?.value ?? undefined) : undefined, zone };
}

function ageOnDate(birthdate: string | null, instant: string, zone: string): number | null {
  if (!birthdate || !/^\d{4}-\d{2}-\d{2}$/.test(birthdate)) return null;
  const born = new Date(birthdate);
  if (Number.isNaN(born.getTime()) || born.toISOString().slice(0, 10) !== birthdate) return null;
  const tourDay = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: zone,
  }).format(new Date(instant));
  const year = Number(tourDay.slice(0, 4)) - born.getUTCFullYear();
  const age = year - Number(tourDay.slice(5) < birthdate.slice(5));
  return age >= 0 ? age : null;
}

export function LiveStatusCard({
  status,
  zone,
  provider = false,
}: {
  status: QuickActions["status"] | undefined;
  zone: string;
  provider?: boolean;
}) {
  const { locale } = useCopy();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { session } = useSessionDesks();
  if (!status) return null;

  const fr = locale === "fr";
  const language = fr ? "fr" : "en";
  const inbox = inboxListPath(pathname);
  const threadSearch = { view: provider ? "centre" : "family" };
  let to: string;
  let search: Record<string, string>;
  let title: string;
  let detail: string;
  let hint: string | undefined;
  let Icon;

  switch (status.kind) {
    case "tour": {
      const tour = status.value;
      const time = formatInViewerZone(tour.start_at, zone, language, { date: false });
      if (!time) return null;
      const family = [
        tour.parent_first_name,
        tour.parent_last_name?.slice(0, 1) && `${tour.parent_last_name[0]}.`,
      ]
        .filter(Boolean)
        .join(" ");
      const age = ageOnDate(tour.birthdate, tour.start_at, zone);
      title = fr ? `Visite aujourd’hui à ${time}` : `Tour today at ${time}`;
      detail = provider && family ? family : tour.centre;
      if (provider && age != null)
        detail += fr ? ` · 1 enfant de ${age} ans` : ` · 1 child, age ${age}`;
      const minutes = Math.ceil((Date.parse(tour.start_at) - Date.now()) / 60_000);
      if (provider && minutes > 0 && minutes <= 60) {
        hint = fr ? `Commence dans ${minutes} min` : `Starts in ${minutes} min`;
      } else if (!provider) {
        hint = tour.centre_note?.trim() || undefined;
      }
      to = tour.conversation_id
        ? `${inbox}/${encodeURIComponent(tour.conversation_id)}`
        : provider
          ? providerDeskPath(pathname)
          : parentDeskPath(pathname);
      search = tour.conversation_id
        ? threadSearch
        : provider
          ? { desk: "calendar" }
          : { tab: "tours" };
      Icon = CalendarCheck;
      break;
    }
    case "offer": {
      const offer = status.value;
      const child = offer.child_label?.trim();
      const expires = formatInViewerZone(offer.expires_at, zone, language);
      const start = offer.start_date
        ? new Intl.DateTimeFormat(fr ? "fr-CA" : "en-CA", {
            month: "short",
            day: "numeric",
            timeZone: "UTC",
          }).format(new Date(offer.start_date))
        : null;
      if (provider) {
        const count = offer.families;
        title =
          count > 1
            ? fr
              ? `${count} familles veulent votre place`
              : `${count} families want your open spot`
            : fr
              ? "Une offre de place est en cours"
              : "You have an open spot offer";
      } else {
        title = child
          ? fr
            ? `Une place s’est libérée pour ${child}`
            : `A spot opened for ${child}`
          : fr
            ? "Une place s’est libérée"
            : "A spot opened for your family";
      }
      const groups: Record<string, string> = fr
        ? { infant: "Poupons", toddler: "Tout-petits", preschool: "Préscolaire" }
        : { infant: "Infants", toddler: "Toddlers", preschool: "Preschool" };
      detail = [provider ? groups[offer.age_group] || offer.centre : offer.centre, start]
        .filter(Boolean)
        .join(" · ");
      hint = expires ? (fr ? `Réponse d’ici le ${expires}` : `Reply by ${expires}`) : undefined;
      to = provider ? providerDeskPath(pathname) : "/parent/spot-offers";
      search = provider
        ? {
            desk: session?.hostListing ? "calendar" : "listings",
            centre: offer.daycare_id,
            calendarPanel: "waitlist",
          }
        : {};
      Icon = Ticket;
      break;
    }
    case "message": {
      const message = status.value;
      const name = provider ? message.parent_name : message.centre;
      title = name
        ? fr
          ? `Nouveau message de ${name}`
          : `New message from ${name}`
        : fr
          ? "Nouveau message"
          : "New message";
      detail = message.centre === name ? "" : message.centre;
      hint = message.body ? (fr ? `« ${message.body} »` : `“${message.body}”`) : undefined;
      to = `${inbox}/${encodeURIComponent(message.id)}`;
      search = threadSearch;
      Icon = MessageSquare;
      break;
    }
  }

  return (
    <Link
      to={to}
      search={search}
      data-ke="live-status-card"
      data-status={status.kind}
      className="ke-live-status touch-manipulation"
    >
      <span className="ke-live-icon">
        <Icon size={26} strokeWidth={1.8} aria-hidden />
      </span>
      <span className="ke-live-text">
        <strong>{title}</strong>
        {detail ? <span>{detail}</span> : null}
        {hint ? <small>{hint}</small> : null}
      </span>
      <span className="ke-live-arrow">
        <ArrowRight size={20} strokeWidth={2.2} aria-hidden />
      </span>
    </Link>
  );
}
