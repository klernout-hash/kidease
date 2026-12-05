import type { ReactNode } from "react";
import { CalendarDays, ChevronRight, Globe, MapPinned, MessageSquare, Phone } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { useCopy } from "@/lib/use-copy";

/**
 * The listing page's action card (Kyle approved the layout on 3 Dec 2026).
 * One card answers "what is open, what does it cost, what do I do next". On a phone it sits
 * right under the centre's name; on the website it is the sticky right column.
 *
 * Every line is optional and comes from the listing's real data: no status strip without a
 * fresh confirmed vacancy, no fee without a posted fee or a fee program, no Call or Website
 * button without a public number or site.
 */
export function ListingActionCard({
  joined,
  parent = false,
  status,
  fee,
  lead,
  primary,
  onMessage,
  waitlistHref,
  secondary,
  call,
  website,
  onDirections,
  claim,
  edit,
  more,
  save,
}: {
  /** True once the centre is live or claimed. False shows the honest "not joined yet" card. */
  joined: boolean;
  /** A parent or a guest: the viewer who can send requests. */
  parent?: boolean;
  status?: { tone: "open" | "wait"; title: string; note?: string } | null;
  fee?: ReactNode;
  lead?: string;
  /** The main button. Null for an account that cannot send parent requests. */
  primary?: { label: string; onClick: () => void; tour: boolean } | null;
  onMessage?: (() => void) | null;
  waitlistHref?: string | null;
  secondary?: { label: string; onClick: () => void } | null;
  call?: { href: string; onClick: () => void } | null;
  website?: { href: string; onClick: () => void } | null;
  onDirections: () => void;
  claim?: { id: string; q: string } | null;
  edit?: ReactNode;
  more?: ReactNode;
  save?: ReactNode;
}) {
  const { t } = useCopy();
  return (
    <div className="ke-listing-action" data-ke="listing-action-card" data-joined={joined ? "true" : "false"}>
      <section
        className="ke-action-card"
        aria-label={primary?.label || t("listingNotJoinedTitle")}
        data-ke={parent ? "listing-parent-actions" : "listing-actions-none"}
      >
        {joined ? null : (
          <div>
            <h2 className="ke-action-title">{t("listingNotJoinedTitle")}</h2>
            <p className="ke-action-note">{t("listingNotJoinedBody")}</p>
          </div>
        )}
        {status ? (
          <div className="ke-action-status" data-tone={status.tone} data-ke="listing-action-status">
            <p className="ke-action-status-title">{status.title}</p>
            {status.note ? <p className="ke-action-status-note">{status.note}</p> : null}
          </div>
        ) : null}
        {fee ? <div className="ke-action-fee" data-ke="listing-action-fee">{fee}</div> : null}
        {edit}
        {joined ? (
          <>
            {primary ? (
              <Button className="ke-action-primary" data-ke="listing-primary-cta" onClick={primary.onClick}>
                {primary.tour ? <CalendarDays className="size-[18px]" aria-hidden /> : null}
                {primary.label}
              </Button>
            ) : null}
            {onMessage ? (
              <Button variant="secondary" className="ke-action-soft" data-ke="listing-card-message" onClick={onMessage}>
                <MessageSquare className="size-[18px]" aria-hidden />
                {t("listingMessageCentre")}
              </Button>
            ) : null}
            {waitlistHref ? (
              <a href={waitlistHref} className="ke-action-link" data-ke="listing-card-waitlist">
                {t("listingJoinWaitlist")}
              </a>
            ) : null}
          </>
        ) : (
          <>
            <div className="ke-action-stack">
              {call ? (
                <a href={call.href} className="ke-action-primary ke-action-anchor" data-ke="listing-card-call" onClick={call.onClick}>
                  <Phone className="size-[18px]" aria-hidden />
                  {t("listingCallCentre")}
                </a>
              ) : null}
              <div className="ke-action-pair">
                {website ? (
                  <a href={website.href} target="_blank" rel="noreferrer" className="ke-action-soft ke-action-anchor" data-ke="listing-card-website" onClick={website.onClick}>
                    <Globe className="size-[18px]" aria-hidden />
                    {t("listingWebsite")}
                  </a>
                ) : null}
                <button type="button" className="ke-action-soft ke-action-anchor" data-ke="listing-card-directions" onClick={onDirections}>
                  <MapPinned className="size-[18px]" aria-hidden />
                  {t("directions")}
                </button>
              </div>
            </div>
            {primary ? (
              <div className="ke-action-ask">
                {lead ? <p className="ke-action-note" data-ke="listing-next-step-lead">{lead}</p> : null}
                <Button variant="secondary" className="ke-action-soft" data-ke="listing-primary-cta" onClick={primary.onClick}>
                  {primary.label}
                </Button>
              </div>
            ) : null}
          </>
        )}
        {secondary ? (
          <button type="button" className="ke-action-link" data-ke="listing-sticky-tour" onClick={secondary.onClick}>
            {secondary.label}
          </button>
        ) : null}
        {joined && primary && lead ? <p className="ke-action-foot" data-ke="listing-next-step-lead">{lead}</p> : null}
        {more || save ? (
          <div className="ke-action-more">
            {more}
            {save}
          </div>
        ) : null}
      </section>
      {claim ? (
        <Link to="/claim" search={claim} className="ke-claim-strip" data-ke="listing-claim-strip">
          <span>
            <span className="ke-claim-strip-title">{t("listingClaimStripTitle")}</span>
            <span className="ke-claim-strip-body">{t("listingClaimStripBody")}</span>
          </span>
          <ChevronRight className="size-5 shrink-0" aria-hidden />
        </Link>
      ) : null}
    </div>
  );
}
