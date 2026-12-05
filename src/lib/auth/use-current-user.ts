import { createContext, createElement, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { SESSION_SETTLE_MS } from "@/lib/timeout";
import { authClient, authEnabled, isLocallySignedOut, subscribeLocalAuth } from "./client";

/** Normalized user shape used across the app, auth on or off. */
export type AppUser = {
  id: string;
  displayName: string | null;
  primaryEmail: string | null;
  profileImageUrl: string | null;
  emailVerified: boolean;
  /** True when this is the sandbox/dev fallback (auth not configured). */
  isDevFallback: boolean;
};

/**
 * Stable fallback user, used ONLY when auth is explicitly disabled
 * (`VITE_AUTH_ENABLED=false`). By default auth is on — the sandbox live preview
 * does real sign-in via the baked preview client. Its id is
 * `"dev-user"` — the SAME id `verify.server.ts` returns server-side — so per-user
 * rows written in that mode belong to one consistent owner.
 */
export const DEV_USER: AppUser = {
  id: "dev-user",
  displayName: "Dev User",
  primaryEmail: "dev@example.com",
  profileImageUrl: null,
  emailVerified: true,
  isDevFallback: true,
};

/**
 * The signed-in account as the server saw it for this request (root
 * beforeLoad → roleChrome.sessionUser). Only used while the browser's own
 * session read is still in flight, so the first render (server HTML and
 * hydration) already shows the desk instead of a skeleton. The browser's
 * session always wins once it answers: signed out means signed out.
 */
const SsrSessionUserContext = createContext<AppUser | null>(null);

/**
 * True while an operator or a daycare looks at the public pages as a visitor
 * (guest view). The page then behaves as signed out: Save, Request a tour and
 * the rest ask the person to sign in instead of acting as the daycare.
 */
const GuestViewContext = createContext(false);

/**
 * Only the two desks use the server's account on the first render. Other
 * pages keep waiting for the browser session, so their buttons still appear
 * only once the page can respond to them.
 */
export function usesSsrSessionUser(pathname: string | null | undefined): boolean {
  return /^(?:\/fr)?\/(?:parent|provider)(?:\/|$)/.test(pathname || "");
}

export function SsrSessionUserProvider({
  user,
  guestView = false,
  children,
}: {
  user: { id: string; name?: string | null; email?: string | null; image?: string | null; emailVerified?: boolean | null } | null | undefined;
  guestView?: boolean;
  children: ReactNode;
}) {
  const value = useMemo(
    () => mapAuthUser(user),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user?.id, user?.name, user?.email, user?.image, user?.emailVerified],
  );
  return createElement(
    GuestViewContext.Provider,
    { value: guestView === true },
    createElement(SsrSessionUserContext.Provider, { value: guestView ? null : value }, children),
  );
}

/** `useCurrentUserState()` result: the user plus the session-loading flag. */
export type CurrentUserState = {
  /** Signed-in user. While a session refetch is pending, the last known user is kept. */
  user: AppUser | null;
  /** True only while the first session is still resolving with no last-known user. */
  isPending: boolean;
};

/**
 * Current user + loading state. Same behavior in live preview and when deployed:
 *   - Auth enabled (default) -> the real signed-in user; `user` is `null` while
 *                            the session resolves (`isPending: true`) and when
 *                            signed out (`isPending: false`). Session comes from
 *                            Better Auth `useSession()` → `/api/auth/get-session`
 *                            (cookie when deployed; bearer in live preview).
 *   - Auth disabled (`VITE_AUTH_ENABLED=false`) -> `DEV_USER`, never pending.
 *
 * Protect a route by waiting out `isPending` before acting on `user` —
 * redirecting on `user: null` alone bounces signed-in visitors to sign-in on
 * every hard reload:
 *
 *   import { RedirectToSignIn } from "@/lib/auth/gates";
 *   const { user, isPending } = useCurrentUserState();
 *   if (isPending) return null;              // still resolving — don't redirect yet
 *   if (!user) return <RedirectToSignIn />;  // definitely signed out
 *
 * `authEnabled` is a module-level constant fixed at load, so the guarded hook
 * call keeps a stable hook order across every render of a given component.
 *
 * A hung `/api/auth/get-session` (cookie Domain mismatch, Cloudflare HTML
 * challenge, wedged Neon) must not leave desks on “Loading” forever. After
 * `SESSION_SETTLE_MS` we treat the visitor as signed out so the shell paints.
 */
export function useCurrentUserState(): CurrentUserState {
  const guestView = useContext(GuestViewContext);
  const state = useSettledUser(SESSION_SETTLE_MS);
  return guestView ? GUEST_VIEW_STATE : state;
}

const GUEST_VIEW_STATE: CurrentUserState = { user: null, isPending: false };

/** True from the moment this tab starts signing out until a new session is confirmed. */
export function useLocallySignedOut(): boolean {
  if (!authEnabled) return false;
  // eslint-disable-next-line react-hooks/rules-of-hooks
  return useSyncExternalStore(subscribeLocalAuth, isLocallySignedOut, () => false);
}

/**
 * Convenience view of `useCurrentUserState().user` for display (e.g.
 * `user?.displayName ?? "Guest"`). NOTE: `null` means *loading OR signed out* —
 * for redirects/guards use `useCurrentUserState()` and check `isPending`.
 */
export function useCurrentUser(): AppUser | null {
  return useCurrentUserState().user;
}

function mapAuthUser(
  user:
    | { id: string; name?: string | null; email?: string | null; image?: string | null; emailVerified?: boolean | null }
    | null
    | undefined,
): AppUser | null {
  if (!user) return null;
  return {
    id: user.id,
    displayName: user.name ?? null,
    primaryEmail: user.email ?? null,
    profileImageUrl: user.image ?? null,
    emailVerified: user.emailVerified === true,
    isDevFallback: false,
  };
}

/**
 * Same as `useCurrentUserState`, but a hung `/api/auth/get-session` must not
 * leave public desks on “Loading” forever. After `timeoutMs`, treat as signed
 * out unless a last-known user exists from this tab session.
 */
export function useSettledUser(timeoutMs = SESSION_SETTLE_MS): CurrentUserState {
  if (!authEnabled) return { user: DEV_USER, isPending: false };
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const ssrUser = useContext(SsrSessionUserContext);
  const { data, isPending } = authClient.useSession();
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const signedOut = useSyncExternalStore(subscribeLocalAuth, isLocallySignedOut, () => false);
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const [expired, setExpired] = useState(false);
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const [seenUser, setLastUser] = useState<AppUser | null>(null);
  // eslint-disable-next-line react-hooks/rules-of-hooks
  useEffect(() => {
    if (!isPending) {
      setExpired(false);
      return;
    }
    const t = window.setTimeout(() => setExpired(true), timeoutMs);
    return () => window.clearTimeout(t);
  }, [isPending, timeoutMs]);
  // A new object every render made `[user]` effects refetch forever.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const mapped = useMemo(
    () => mapAuthUser(data?.user),
    // Session fields, not the session object. A new object every render was the loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data?.user?.id, data?.user?.name, data?.user?.email, data?.user?.image, data?.user?.emailVerified],
  );
  // eslint-disable-next-line react-hooks/rules-of-hooks
  useEffect(() => {
    if (signedOut) {
      setLastUser(null);
      return;
    }
    if (mapped) setLastUser(mapped);
    else if (!isPending) setLastUser(null);
  }, [
    signedOut,
    isPending,
    mapped,
    mapped?.id,
    mapped?.displayName,
    mapped?.primaryEmail,
    mapped?.profileImageUrl,
    mapped?.emailVerified,
  ]);
  if (signedOut) return { user: null, isPending: false };
  if (mapped) return { user: mapped, isPending: false };
  // Last user this tab saw, else the account the server rendered for.
  const lastUser = seenUser ?? ssrUser;
  if (isPending && !expired) return { user: lastUser, isPending: !lastUser };
  if (expired) return { user: lastUser, isPending: false };
  return { user: null, isPending: false };
}
