import type { CallerCard } from "@/lib/call-notes";
import { participantInitials } from "@/lib/inbox-thread-ui";
import { useCopy } from "@/lib/use-copy";

/**
 * Who is calling: photo (or initials), name, and what they are to the reader.
 * Shown on the incoming voice and video call banners. No phone number, ever.
 */
export function CallerCardView({ card, fallbackName = "" }: { card: CallerCard | null; fallbackName?: string }) {
  const { t } = useCopy();
  const name = (card?.name || fallbackName || "").trim();
  if (!name) return null;
  const centre = (card?.centreName || "").trim();
  const subtitle =
    card?.role === "support"
      ? t("callerRoleSupport")
      : card?.role === "parent"
        ? centre
          ? `${t("callerRoleParent")} · ${centre}`
          : t("callerRoleParent")
        : card?.role === "centre"
          ? t("callerRoleCentre")
          : "";
  return (
    <div className="mt-2 flex min-w-0 items-center gap-3" data-ke="caller-card" data-ke-caller-role={card?.role || "unknown"}>
      {card?.image ? (
        <img src={card.image} alt="" width={48} height={48} className="ke-avatar size-12 shrink-0 rounded-full object-cover" />
      ) : (
        <span className="ke-avatar grid size-12 shrink-0 place-items-center rounded-full bg-surface-2 text-sm font-semibold text-fg" aria-hidden>
          {participantInitials(name)}
        </span>
      )}
      <div className="min-w-0">
        <p className="break-words text-base font-semibold leading-tight" data-ke="caller-name">
          <bdi>{name}</bdi>
        </p>
        {subtitle ? (
          <p className="break-words text-sm text-muted" data-ke="caller-subtitle">
            <bdi>{subtitle}</bdi>
          </p>
        ) : null}
      </div>
    </div>
  );
}
