import { useRouteContext } from "@tanstack/react-router";
import { chromeRole, serverSaysGuest, type ChromeRole } from "@/lib/role-access";
import type { RoleChromePayload } from "@/lib/server/role-route";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import "./duo-hinge.css";

export type RoleChromeState = {
  pending: boolean;
  signedIn: boolean;
  role: ChromeRole;
  paid: boolean;
  planLabel: string | null;
  renewsOn: string | null;
  ownedSlugs: string[];
  e2e: boolean;
  subscriptionsEnabled: boolean;
  /** FEATURE_GOV_PORTAL. Default false. */
  govPortalLink: boolean;
  /** FEATURE_STAFF_JOB_BOARD. Default false. Footer links only. */
  staffJobsLink: boolean;
  /** FEATURE_BG_CHECK_GUIDE. Default false. */
  bgCheckGuide: boolean;
  /** An operator or a daycare is looking at the public site as a signed-out visitor. */
  guestView?: boolean;
  guestViewKind?: "operator" | "daycare";
};

const GUEST: RoleChromeState = {
  pending: false,
  signedIn: false,
  role: "guest",
  paid: false,
  planLabel: null,
  renewsOn: null,
  ownedSlugs: [],
  e2e: false,
  subscriptionsEnabled: false,
  govPortalLink: false,
  staffJobsLink: false,
  bgCheckGuide: false,
};

/**
 * The root beforeLoad already loaded role chrome for this request.
 * While that payload is missing, hide role menus instead of flashing guest links.
 * A signed-in visitor with a server role keeps that role even if the client
 * session desks have not arrived.
 */
export function useRoleChrome(): RoleChromeState {
  const ctx = useRouteContext({ from: "__root__" }) as { roleChrome?: RoleChromePayload };
  const remote = ctx.roleChrome;
  const { user, isPending } = useCurrentUserState();

  if (remote?.guestView) {
    return {
      ...GUEST,
      guestView: true,
      guestViewKind: remote.guestViewKind === "daycare" ? "daycare" : "operator",
      subscriptionsEnabled: remote.subscriptionsEnabled === true,
      govPortalLink: remote.govPortalLink === true,
      staffJobsLink: remote.staffJobsLink === true,
      bgCheckGuide: remote.bgCheckGuide === true,
    };
  }

  if (remote?.role) {
    return {
      pending: false,
      signedIn: true,
      role: chromeRole(remote.role),
      paid: remote.paid,
      planLabel: remote.planLabel,
      renewsOn: remote.renewsOn,
      ownedSlugs: remote.ownedSlugs,
      e2e: remote.e2e,
      subscriptionsEnabled: remote.subscriptionsEnabled === true,
      govPortalLink: remote.govPortalLink === true,
      staffJobsLink: remote.staffJobsLink === true,
      bgCheckGuide: remote.bgCheckGuide === true,
    };
  }

  if (serverSaysGuest(remote, Boolean(user))) {
    return {
      ...GUEST,
      e2e: remote?.e2e === true,
      subscriptionsEnabled: remote?.subscriptionsEnabled === true,
      govPortalLink: remote?.govPortalLink === true,
      staffJobsLink: remote?.staffJobsLink === true,
      bgCheckGuide: remote?.bgCheckGuide === true,
    };
  }

  if (remote?.signedIn || remote?.degraded || isPending || user) {
    return { ...GUEST, pending: true, signedIn: true };
  }

  if (!remote) return { ...GUEST, pending: true };
  // Guests have no role. The plans switch still arrives on this payload.
  return {
    ...GUEST,
    e2e: remote.e2e,
    subscriptionsEnabled: remote.subscriptionsEnabled === true,
    govPortalLink: remote.govPortalLink === true,
    staffJobsLink: remote.staffJobsLink === true,
    bgCheckGuide: remote.bgCheckGuide === true,
  };
}
