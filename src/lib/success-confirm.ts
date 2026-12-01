import type { CopyKey } from "./copy.ts";
import { hapticLight } from "./native.ts";

/** Compact toast lifetime. Milestone dialogs stay until the person picks a next step. */
export const SUCCESS_TOAST_MS = 1500;

/** Ignore a second toast from the same success (catalog confirm + sonner). */
const TOAST_DEDUPE_MS = 700;

export type SuccessVariant = "modal" | "toast";

export type SuccessActionId =
  | "info"
  | "tour"
  | "spot"
  | "message"
  | "accountCreated"
  | "childAdded"
  | "childSaved"
  | "profileSaved"
  | "alertsSaved"
  | "searchSaved"
  | "listingSaved"
  | "listingRemoved"
  | "waitlistJoined"
  | "waitlistLeft"
  | "reviewSubmitted"
  | "contactSent"
  | "resetRequested"
  | "claimSubmitted"
  | "applicationSubmitted"
  | "listingEdits"
  | "photoUploaded"
  | "licenceUploaded"
  | "screeningUploaded"
  | "replySent"
  | "tourAccepted"
  | "tourDeclined"
  | "openingsUpdated"
  | "feesUpdated"
  | "stepCompleted"
  | "daycareApproved"
  | "unlive"
  | "licenceAttached"
  | "screeningAttested"
  | "photoStraightened"
  | "editsSaved"
  | "noticeSent"
  | "markedRead"
  | "waiting";

export type SuccessAction = {
  variant: SuccessVariant;
  titleKey: CopyKey;
  bodyKey?: CopyKey;
};

/**
 * One map for every milestone and quick confirmation.
 * Titles stay specific. The "Good Job" / "Bravo !" kicker is shared and not stored here.
 */
export const SUCCESS_ACTIONS: Record<SuccessActionId, SuccessAction> = {
  info: { variant: "modal", titleKey: "requestSentHeadline", bodyKey: "requestSentBodyInfo" },
  tour: { variant: "modal", titleKey: "requestSentHeadlineTour", bodyKey: "requestSentBodyTour" },
  spot: { variant: "modal", titleKey: "requestSentHeadline", bodyKey: "requestSentBodySpot" },
  message: { variant: "modal", titleKey: "requestSentHeadline", bodyKey: "requestSentBodyMessage" },
  accountCreated: { variant: "modal", titleKey: "successAccountCreated", bodyKey: "successAccountCreatedBody" },
  childAdded: { variant: "toast", titleKey: "successChildAdded", bodyKey: "successSavedBody" },
  childSaved: { variant: "toast", titleKey: "profileSaved", bodyKey: "successSavedBody" },
  // /account save: one toast titled "Saved" / "Enregistré" (#1014 item 9a).
  profileSaved: { variant: "toast", titleKey: "successSaved", bodyKey: "successSavedBody" },
  alertsSaved: { variant: "toast", titleKey: "alertPrefsSaved", bodyKey: "successSavedBody" },
  searchSaved: { variant: "modal", titleKey: "saveSearchSaved", bodyKey: "successSearchSavedBody" },
  listingSaved: { variant: "toast", titleKey: "savedToShortlist" },
  listingRemoved: { variant: "toast", titleKey: "removedFromShortlist" },
  waitlistJoined: { variant: "modal", titleKey: "successWaitlistJoined", bodyKey: "waitlistRequestSaved" },
  waitlistLeft: { variant: "toast", titleKey: "successWaitlistLeft" },
  reviewSubmitted: { variant: "modal", titleKey: "successReviewSubmitted", bodyKey: "reviewSent" },
  contactSent: { variant: "modal", titleKey: "successMessageSent", bodyKey: "successContactBody" },
  resetRequested: { variant: "modal", titleKey: "successResetSent", bodyKey: "successResetBody" },
  claimSubmitted: { variant: "modal", titleKey: "successClaimSubmitted", bodyKey: "claimPendingBody" },
  applicationSubmitted: { variant: "modal", titleKey: "successApplicationSubmitted", bodyKey: "successApplicationBody" },
  listingEdits: { variant: "toast", titleKey: "successListingSaved", bodyKey: "successListingSavedBody" },
  photoUploaded: { variant: "toast", titleKey: "successPhotoUploaded", bodyKey: "successListingSavedBody" },
  licenceUploaded: { variant: "modal", titleKey: "successLicenceUploaded", bodyKey: "licenceOnFile" },
  screeningUploaded: { variant: "modal", titleKey: "successDocumentUploaded", bodyKey: "successSavedBody" },
  replySent: { variant: "toast", titleKey: "successReplySent", bodyKey: "successReplyBody" },
  tourAccepted: { variant: "toast", titleKey: "tourAccepted" },
  tourDeclined: { variant: "toast", titleKey: "tourDeclined" },
  openingsUpdated: { variant: "toast", titleKey: "successOpeningsUpdated", bodyKey: "vacancyRefreshed" },
  feesUpdated: { variant: "toast", titleKey: "successFeesUpdated", bodyKey: "successSavedBody" },
  stepCompleted: { variant: "modal", titleKey: "successStepCompleted", bodyKey: "successAttestBody" },
  daycareApproved: { variant: "modal", titleKey: "successDaycareApproved" },
  unlive: { variant: "modal", titleKey: "successUnlive", bodyKey: "successUnliveBody" },
  licenceAttached: { variant: "toast", titleKey: "successLicenceAttached" },
  screeningAttested: { variant: "toast", titleKey: "successScreeningAttested", bodyKey: "successAttestBody" },
  photoStraightened: { variant: "toast", titleKey: "successPhotoStraightened" },
  editsSaved: { variant: "toast", titleKey: "successChangesSaved", bodyKey: "successSavedBody" },
  noticeSent: { variant: "toast", titleKey: "successNoticeSent" },
  markedRead: { variant: "toast", titleKey: "successMarkedRead" },
  waiting: { variant: "toast", titleKey: "successWaiting" },
};

export function successAction(id: SuccessActionId): SuccessAction {
  return SUCCESS_ACTIONS[id];
}

/**
 * Approve → Live only celebrates when the decision write and every health
 * check passed. A thrown error or a failed downstream check stays a failure.
 */
export function approvalSuccessReady(
  result: { ok?: boolean; health?: { ok?: boolean } | null } | null | undefined,
): boolean {
  return Boolean(result?.ok && result.health?.ok);
}

export type SuccessRequest = {
  variant: SuccessVariant;
  title: string;
  body?: string;
  kicker?: string;
  photo?: string | null;
  contextTitle?: string;
  contextMeta?: string;
  contextDetail?: string;
  primaryLabel?: string;
  onPrimary?: () => void;
  secondaryLabel?: string;
  onClose?: () => void;
  /** Short list under the body. Other success screens leave this empty. */
  points?: string[];
  /** Full-screen burst. Paid upgrade and add-on confirmation only. */
  confetti?: boolean;
  /** Static check. Cancel confirmations set this and leave confetti off. */
  quiet?: boolean;
};

type Deliver = (request: SuccessRequest) => void;

let deliver: Deliver | null = null;
let lastShownAt = 0;

// A fast save can finish before the lazy host mounts. Keep at most the latest
// toast and milestone for a short replay window; never buffer on the server.
const HOST_PENDING_MS = 10_000;
const pending = new Map<SuccessVariant, { request: SuccessRequest; at: number }>();

const PENDING_CELEBRATION_KEY = "ke-good-job";

export function bindSuccessHost(next: Deliver | null) {
  deliver = next;
  lastShownAt = 0;
  if (next) {
    const queued = [...pending.values()];
    pending.clear();
    for (const item of queued) {
      if (Date.now() - item.at <= HOST_PENDING_MS) {
        lastShownAt = Date.now();
        next(item.request);
      }
    }
  }
  return () => {
    if (deliver === next) deliver = null;
  };
}

/** Show a confirmation. Call only after the write has succeeded. */
export function confirmSuccess(request: SuccessRequest) {
  const now = Date.now();
  const bareToast = request.variant === "toast" && !request.title.trim();
  // A bare Good Job right after a catalog toast or dialog would stack. Keep the first.
  if (bareToast && now - lastShownAt < TOAST_DEDUPE_MS) return;
  lastShownAt = now;
  // A light tap with every saved / sent / checked-in confirmation (native app, Haptics on).
  void hapticLight().catch(() => undefined);
  if (deliver) deliver(request);
  else if (typeof window !== "undefined") pending.set(request.variant, { request, at: now });
}

/**
 * Brief Good Job toast. Call only after a write succeeds.
 * An empty title leaves the shared kicker ("Good Job" / "Bravo !") on its own.
 */
export function celebrateSuccess(title?: string) {
  const detail = (title || "").trim();
  confirmSuccess({ variant: "toast", title: detail });
}

/** Full-page navigations (government sign-in) unload before the toast can paint. */
export function celebrateAfterNavigation() {
  try {
    sessionStorage.setItem(PENDING_CELEBRATION_KEY, "1");
  } catch {
    /* private mode */
  }
}

export function consumePendingCelebration() {
  try {
    if (sessionStorage.getItem(PENDING_CELEBRATION_KEY) !== "1") return;
    sessionStorage.removeItem(PENDING_CELEBRATION_KEY);
  } catch {
    return;
  }
  celebrateSuccess();
}

type SuccessToastApi = {
  success: (message?: unknown, data?: unknown) => unknown;
};

/**
 * Every sonner success toast also shows Good Job.
 * `toast.error` is left alone.
 */
export function attachSuccessToastBridge(
  api: SuccessToastApi,
  celebrate: () => void = () => celebrateSuccess(),
) {
  const current = api.success as SuccessToastApi["success"] & { __keGoodJob?: boolean };
  if (current.__keGoodJob) return;
  const original = api.success.bind(api);
  const wrapped = ((message?: unknown, data?: unknown) => {
    celebrate();
    return original(message, data);
  }) as typeof current;
  wrapped.__keGoodJob = true;
  api.success = wrapped;
}

/** Map a catalog action through the active locale, then show it. */
export function confirmAction(
  t: (key: CopyKey) => string,
  id: SuccessActionId,
  extra?: Partial<SuccessRequest>,
) {
  const action = SUCCESS_ACTIONS[id];
  const { variant, title, body, ...rest } = extra ?? {};
  confirmSuccess({
    variant: variant ?? action.variant,
    title: title ?? t(action.titleKey),
    body: body ?? (action.bodyKey ? t(action.bodyKey) : undefined),
    ...rest,
  });
}
