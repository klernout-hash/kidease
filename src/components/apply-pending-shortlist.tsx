import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { confirmAction } from "@/lib/success-confirm";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { listSavedIds, saveDaycare } from "@/lib/server/family";
import { addGuestShortlist, takeGuestShortlist } from "@/lib/guest-shortlist";
import { capturePostHogEvent } from "@/lib/posthog";
import { clearShortlistCache, markShortlistCache, takePendingSave, writeShortlistCache } from "@/lib/shortlist";
import { SIGNUP_FUNNEL_EVENT, signupFunnelPayload } from "@/lib/signup-funnel";
import { useCopy } from "@/lib/use-copy";

/** After sign-in, persist the centre the guest tried to save. */
export function ApplyPendingShortlist() {
  const { user, isPending } = useCurrentUserState();
  const { t } = useCopy();
  const ran = useRef(false);

  useEffect(() => {
    if (!isPending && !user) {
      clearShortlistCache();
      ran.current = false;
    }
  }, [user, isPending]);

  useEffect(() => {
    if (isPending || !user || ran.current) return;
    const pending = takePendingSave();
    const guest = takeGuestShortlist();
    const ids = [...new Set([...(pending ? [pending] : []), ...guest.map((row) => row.id)])];
    if (!ids.length) return;
    ran.current = true;
    for (const id of ids) markShortlistCache(id, true, user.id);
    // One failed id must not drop the others. Failed ids go back to this
    // browser's guest list so the next page load tries again, and the parent
    // is told instead of the heart silently going empty.
    void Promise.allSettled(ids.map((id) => saveDaycare({ data: id })))
      .then(async (results) => {
        const failed = ids.filter((_, i) => results[i]?.status === "rejected");
        const carried = ids.length - failed.length;
        // A centre that is gone stays gone. Anything else is tried again later.
        for (const [i, id] of ids.entries()) {
          const result = results[i];
          if (result?.status !== "rejected") continue;
          const gone = result.reason instanceof Error && result.reason.message === "Listing not found";
          if (!gone) addGuestShortlist({ id });
        }
        try {
          writeShortlistCache(await listSavedIds(), user.id);
        } catch {
          for (const id of failed) markShortlistCache(id, false, user.id);
        }
        if (carried) {
          capturePostHogEvent(
            SIGNUP_FUNNEL_EVENT,
            signupFunnelPayload("shortlist_carried", { carried, source: "login" }),
          );
        }
        if (failed.length) toast.error(t("saveRetry"));
        else if (ids.length > 1) toast.message(t("guestShortlistCarried"));
        else confirmAction(t, "listingSaved");
      });
  }, [user, isPending, t]);

  return null;
}
