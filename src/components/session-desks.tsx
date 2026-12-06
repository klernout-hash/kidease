import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { getMyDesks } from "@/lib/server/roles";
import { QUERY_STALE_MS, dedupedQuery } from "@/lib/fn-query";
import { SESSION_SETTLE_MS, withTimeout } from "@/lib/timeout";
import {
  canVisitDesk,
  clearStickyDesk,
  deskFromPathname,
  parseDeskQuery,
  readStickyDesk,
  sanitizeStickyDesk,
  writeStickyDesk,
  type DeskKey,
  type SessionDesks,
} from "@/lib/desks";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { stripLocalePrefix } from "@/lib/locale-path";

type SessionDesksState = {
  session: SessionDesks | null;
  ready: boolean;
  error: boolean;
  sticky: DeskKey | null;
  setSticky: (desk: DeskKey) => void;
};

const EMPTY: SessionDesksState = {
  session: null,
  ready: false,
  error: false,
  sticky: null,
  setSticky: () => undefined,
};

/** Retries after a failed or timed-out getMyDesks, on the same page. */
const SESSION_DESK_RETRIES = 2;
const SESSION_DESK_RETRY_MS = 1500;

const SessionDesksContext = createContext<SessionDesksState>(EMPTY);

export const SESSION_DESKS_REFRESH = "ke:session-desks-refresh";

/**
 * Badges (bell, unread messages, menu) come from getMyDesks. Call this after a
 * read changes a count (Mark all read, opening a thread) so they update now,
 * not on the next reload (B03a).
 */
export function refreshSessionDesks(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(SESSION_DESKS_REFRESH));
}

/** Desk routes need the full session. Public pages use the lighter role chrome. */
export function needsSessionDesks(pathname: string): boolean {
  const path = stripLocalePrefix(pathname).replace(/\/+$/, "") || "/";
  return (
    path === "/parent" ||
    path.startsWith("/parent/") ||
    path === "/provider" ||
    path.startsWith("/provider/") ||
    path === "/admin" ||
    path.startsWith("/admin/") ||
    path.startsWith("/admin-") ||
    path === "/support" ||
    path.startsWith("/support/") ||
    path === "/account" ||
    path.startsWith("/account/") ||
    path === "/inbox" ||
    path.startsWith("/inbox/") ||
    path === "/notifications" ||
    path.startsWith("/notifications/") ||
    path === "/menu" ||
    path.startsWith("/menu/")
  );
}

/**
 * One shared getMyDesks fetch per signed-in session.
 * Mount once under AuthProvider: do not call getMyDesks from every desk page.
 */
export function SessionDesksProvider({ children }: { children: ReactNode }) {
  const { user, isPending } = useCurrentUserState();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const deskQuery = useRouterState({
    select: (s) => parseDeskQuery((s.location.search as { desk?: unknown }).desk as string | undefined),
  });
  const [session, setSession] = useState<SessionDesks | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const [sticky, setStickyState] = useState<DeskKey | null>(null);
  const loadedFor = useRef<string | null>(null);
  const lastBump = useRef(0);
  // A timed-out or failed getMyDesks used to stick until the next pathname
  // change: /provider then had no session (no owner flag, no hostListing), so
  // Today could stay empty and the Calendar tab pointed at ?desk=tours.
  const [retry, setRetry] = useState(0);
  const [bump, setBump] = useState(0);

  useEffect(() => {
    const onRefresh = () => setBump((n) => n + 1);
    window.addEventListener(SESSION_DESKS_REFRESH, onRefresh);
    return () => window.removeEventListener(SESSION_DESKS_REFRESH, onRefresh);
  }, []);

  function setSticky(desk: DeskKey) {
    writeStickyDesk(desk);
    setStickyState(desk);
  }

  useEffect(() => {
    setStickyState(readStickyDesk());
  }, []);

  useEffect(() => {
    if (isPending) return;
    if (!user) {
      loadedFor.current = null;
      setSession(null);
      setStickyState(null);
      setError(false);
      setReady(true);
      return;
    }
    if (loadedFor.current !== user.id) {
      loadedFor.current = user.id;
      setSession(null);
      setReady(false);
      setRetry(0);
    }
    if (!needsSessionDesks(pathname)) {
      setError(false);
      setReady(true);
      return;
    }
    let cancelled = false;
    const wantFresh = bump > lastBump.current;
    lastBump.current = bump;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    setError(false);
    void dedupedQuery(
      `get-my-desks:${user.id}`,
      QUERY_STALE_MS,
      () => withTimeout(getMyDesks(), SESSION_SETTLE_MS, "get-desks-timeout"),
      wantFresh ? { fresh: true } : undefined,
    )
      .then((s) => {
        if (cancelled) return;
        setSession(s);
        setStickyState((prev) => {
          const next = sanitizeStickyDesk(prev, s.desks, s.role, s.email);
          if (next !== prev) {
            if (next) writeStickyDesk(next);
            else clearStickyDesk();
          }
          return next;
        });
        setReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        setError(true);
        setReady(true);
        if (retry < SESSION_DESK_RETRIES) {
          retryTimer = setTimeout(() => {
            if (!cancelled) setRetry((n) => n + 1);
          }, SESSION_DESK_RETRY_MS);
        }
      });
    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [user?.id, isPending, pathname, retry, bump]);

  useEffect(() => {
    const fromPath = deskFromPathname(pathname);
    if (fromPath && (!session || canVisitDesk(session.desks, fromPath, session.role, session.email))) {
      setSticky(fromPath);
      return;
    }
    if (deskQuery && (!session || canVisitDesk(session.desks, deskQuery, session.role, session.email))) {
      setSticky(deskQuery);
    }
  }, [pathname, deskQuery, session]);

  return (
    <SessionDesksContext.Provider value={{ session, ready, error, sticky, setSticky }}>
      {children}
    </SessionDesksContext.Provider>
  );
}

export function useSessionDesks(): SessionDesksState {
  return useContext(SessionDesksContext);
}
