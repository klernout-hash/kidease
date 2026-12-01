/**
 * Notice-centre titles (provider, parent and government desks) in the
 * recipient's own language. Callers still pass the English title; it is the
 * lookup key. Unknown titles pass through unchanged.
 * Pure: scripts/notification-routing.test.mjs loads this in Node.
 */

import { tx, type CopyKey } from "./copy.ts";

export const ROLE_NOTICE_TITLE_KEYS: Record<string, CopyKey> = {
  "Withdrawal notice": "roleNoticeWithdrawal",
  "Withdrawal notice cancelled": "roleNoticeWithdrawalCancelled",
  "Subsidy status updated": "roleNoticeSubsidy",
  "Enrolment update": "roleNoticeEnrolment",
  "Claim approved": "roleNoticeClaimApproved",
  "Claim declined": "roleNoticeClaimDeclined",
  "Deletion request": "roleNoticeDeletion",
  "Export request": "roleNoticeExport",
  "Listing change to review": "roleNoticeChangeReview",
  "Listing change approved": "roleNoticeChangeApproved",
  "Listing change declined": "roleNoticeChangeDeclined",
  "Listing change returned": "roleNoticeChangeReturned",
  "Listing change sent again": "roleNoticeChangeAgain",
  "Update on your complaint": "roleNoticeComplaint",
  "Child profile updated": "roleNoticeChildProfile",
  "Pickup checked": "roleNoticePickupChecked",
  "Pickup needs a check": "roleNoticePickupCheck",
  "Item needs an admin": "roleNoticeEscalation",
};

export function localizedNoticeTitle(title: string, locale: "en" | "fr"): string {
  const key = ROLE_NOTICE_TITLE_KEYS[String(title || "").trim()];
  return key ? tx(locale, key) : title;
}
