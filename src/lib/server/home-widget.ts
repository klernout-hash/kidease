import { createServerFn } from "@tanstack/react-start";
import { homeWidgetSnapshot, type HomeWidgetSnapshot, type TourDayCard } from "@/lib/home-widget";

type NativeHome = { snapshot: HomeWidgetSnapshot; card?: TourDayCard };

export const readNativeHome = createServerFn({ method: "POST" })
  .validator((platform: "ios" | "android") => (platform === "ios" ? "ios" : "android"))
  .handler(async ({ data: platform }): Promise<NativeHome> => {
    const { getRequest, setResponseHeader, setResponseStatus } =
      await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "private, no-store");
    const { evaluateFeatureFlag } = await import("@/lib/flags");
    const widget = evaluateFeatureFlag(
      platform === "ios" ? "FEATURE_APPLE_HOME_WIDGET" : "FEATURE_ANDROID_HOME_WIDGET",
    );
    const tourDay =
      evaluateFeatureFlag("FEATURE_TOUR_DAY_CARD") &&
      (platform === "android" || evaluateFeatureFlag("FEATURE_APPLE_LIVE_ACTIVITIES"));
    const empty: NativeHome = { snapshot: {} };
    if (!widget && !tourDay) return empty;
    const { clientAddress, takeDurableLimit } = await import("@/lib/server/durable-limit");
    if (
      !(await takeDurableLimit(
        `native-home:ip:${clientAddress(getRequest().headers)}`,
        180,
        60_000,
      ))
    ) {
      setResponseStatus(429);
      return empty;
    }
    // Use the verified account directly. Admin view-as must never personalize a widget.
    const { getVerifiedAuthSession } = await import("@/lib/auth/verify.server");
    const session = await getVerifiedAuthSession();
    if (!session) return empty;
    if (!(await takeDurableLimit(`native-home:user:${session.id}`, 30, 60_000))) {
      setResponseStatus(429);
      return empty;
    }

    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const [parent] = await sql<{ role: string }>`
      select role from profiles where user_id = ${session.id} and deleted_at is null
    `;
    if (parent?.role !== "parent") return empty;

    const tours = await sql<{
      name: string;
      slug: string;
      conversation_id: string | null;
      start_at: Date | string;
      end_at: Date | string;
      timezone: string;
    }>`
      select distinct on (w.start_at <= now())
        d.name, d.slug, t.conversation_id, w.start_at, w.end_at, w.timezone
      from tour_requests t
      join tour_windows w on w.id = t.window_id and w.daycare_id = t.daycare_id
      join daycares d on d.id = t.daycare_id
      where t.user_id = ${session.id} and t.status in ('accepted', 'confirmed')
        and w.end_at > now() and trim(d.name) <> ''
        and (w.start_at > now() or ${tourDay})
      order by (w.start_at <= now()) asc, w.start_at, t.id
      limit 2
    `;
    const now = Date.now();
    const upcoming = tours.find((row) => new Date(row.start_at).getTime() > now);
    const tour = tours.find((row) => new Date(row.start_at).getTime() <= now) ?? upcoming;
    const nextTour = upcoming
      ? { startAt: new Date(upcoming.start_at).toISOString(), centreName: upcoming.name.trim() }
      : undefined;
    const [counts] = widget
      ? await sql<{ saved: number; spots: number }>`
      select
        (select count(*)::int from saved_daycares where user_id = ${session.id}) as saved,
        (select count(*)::int from search_alert_notices
         where user_id = ${session.id} and read_at is null
           and kind in ('waitlist_pulse', 'vacancy_reconfirmed')) as spots
    `
      : [];
    return {
      snapshot: widget ? homeWidgetSnapshot(nextTour, counts?.saved ?? 0, counts?.spots ?? 0) : {},
      ...(tourDay && tour
        ? {
            card: {
              startAt: new Date(tour.start_at).toISOString(),
              centreName: tour.name.trim(),
              endAt: new Date(tour.end_at).toISOString(),
              timeZone: tour.timezone,
              directionsPath: `/daycare/${encodeURIComponent(tour.slug)}#listing-location`,
              messagePath: tour.conversation_id
                ? `/inbox/${encodeURIComponent(tour.conversation_id)}`
                : "/inbox",
            },
          }
        : {}),
    };
  });
