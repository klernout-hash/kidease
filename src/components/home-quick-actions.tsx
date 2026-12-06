import { Link } from "@tanstack/react-router";
import { CalendarCheck, Hourglass, MessageSquare, ChevronRight } from "lucide-react";
import { LiveStatusCard, useQuickActions } from "@/components/live-status-card";
import { useRoleChrome } from "@/components/role-chrome";
import { localePath } from "@/lib/locale-path";
import { quickActionCopy, showGetStarted } from "@/lib/quick-actions";
import { useCopy } from "@/lib/use-copy";

const actions = [
  { id: "book", icon: CalendarCheck, to: "/search" },
  { id: "wait", icon: Hourglass, to: "/waitlist" },
  { id: "message", icon: MessageSquare, to: "/search" },
] as const;

export function HomeQuickActions({ city }: { city: string }) {
  const { locale } = useCopy();
  const copy = quickActionCopy[locale === "fr" ? "fr" : "en"];
  const chrome = useRoleChrome();
  const guest = chrome.guestView || (!chrome.signedIn && !chrome.pending);
  const parent = !guest && chrome.role === "parent";
  const { data, zone } = useQuickActions("parent", parent);
  const show = showGetStarted(guest ? "guest" : parent ? "parent" : "other", data?.hasActivity);
  if (!show && !data?.status) return null;

  return (
    <div data-ke="home-quick-actions" className="ke-home-quick">
      <LiveStatusCard status={data?.status} zone={zone} />
      {show ? (
        <section aria-labelledby="ke-get-started">
          <h2 id="ke-get-started">{copy.start}</h2>
          <div className="ke-quick-grid">
            {actions.map(({ id, icon: Icon, to }) => (
              <Link
                key={id}
                to={localePath(to, locale)}
                search={
                  id === "wait"
                    ? {}
                    : { city, live: 1, sort: id === "book" ? "distance" : undefined }
                }
                className="ke-quick-row touch-manipulation"
                data-action={id}
              >
                <span className="ke-quick-icon">
                  <Icon size={26} strokeWidth={1.8} aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <strong>{copy[id][0]}</strong>
                  <small>{copy[id][1]}</small>
                </span>
                <ChevronRight
                  size={20}
                  strokeWidth={1.8}
                  className="shrink-0 text-muted"
                  aria-hidden
                />
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
