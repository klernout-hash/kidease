import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
  canSeeProviderSubscriptions,
  envFlagOn,
  inAppChatEnabled,
  providerSubscriptionsEnabled,
  pushEnabled,
  smsEnabled,
  videoEnabled,
} from "../src/lib/features.ts";
import {
  CHAT_SCAFFOLD_READY,
  chatComposerState,
  refuseScaffoldChatSend,
} from "../src/lib/chat-scaffold.ts";
import { FEATURE_FLAG_CATALOG, FLAG_DEFAULTS } from "../src/lib/flags.ts";
import { FCM_LAB_NEXT_STEPS } from "../src/lib/push.ts";
import { TWILIO_VIDEO_LAB_NEXT_STEPS, VIDEO_SDK_WIRED } from "../src/lib/video.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("feature flags default off and only accept explicit on values", () => {
  assert.equal(envFlagOn(undefined), false);
  assert.equal(envFlagOn("0"), false);
  assert.equal(envFlagOn("false"), false);
  assert.equal(inAppChatEnabled({}), false);
  assert.equal(inAppChatEnabled({ FEATURE_INAPP_CHAT: "1" }), true);
  assert.equal(pushEnabled({}), false);
  assert.equal(pushEnabled({ FEATURE_PUSH: "true" }), true);
  assert.equal(smsEnabled({}), false);
  assert.equal(smsEnabled({ FEATURE_SMS: "1" }), true);
  assert.equal(videoEnabled({}), false);
  assert.equal(videoEnabled({ FEATURE_VIDEO: "1" }), true);
  assert.equal(providerSubscriptionsEnabled({}), false);
  assert.equal(providerSubscriptionsEnabled({ FEATURE_PROVIDER_SUBSCRIPTIONS: "1" }), true);
  assert.equal(providerSubscriptionsEnabled({ FEATURE_PROVIDER_SUBSCRIPTIONS: "0" }), false);
  assert.equal(canSeeProviderSubscriptions("admin", {}), true);
  assert.equal(canSeeProviderSubscriptions("admin", { FEATURE_PROVIDER_SUBSCRIPTIONS: "0" }), true);
  assert.equal(canSeeProviderSubscriptions("provider", {}), false);
  assert.equal(canSeeProviderSubscriptions("provider", { FEATURE_PROVIDER_SUBSCRIPTIONS: "0" }), false);
  assert.equal(canSeeProviderSubscriptions("provider", { FEATURE_PROVIDER_SUBSCRIPTIONS: "1" }, true), true);
  assert.equal(canSeeProviderSubscriptions("parent", {}, true), false);
  assert.equal(canSeeProviderSubscriptions("parent", { FEATURE_PROVIDER_SUBSCRIPTIONS: "1" }, true), true);
  assert.equal(canSeeProviderSubscriptions("parent", { FEATURE_PROVIDER_SUBSCRIPTIONS: "1" }), false);
  assert.equal(CHAT_SCAFFOLD_READY, false);
  assert.equal(FLAG_DEFAULTS.FEATURE_PUSH, false);
  assert.equal(FLAG_DEFAULTS.FEATURE_VIDEO, false);
  assert.equal(VIDEO_SDK_WIRED, true);
  const off = chatComposerState(false);
  const on = chatComposerState(true);
  assert.equal(off.disabled, true);
  assert.equal(off.enabled, false);
  assert.equal(off.reason, "feature_off");
  assert.match(off.message, /FEATURE_INAPP_CHAT is off/);
  assert.equal(on.disabled, true);
  assert.equal(on.enabled, false);
  assert.equal(on.reason, "scaffold_not_ready");
  const refused = refuseScaffoldChatSend({ threadId: "t1", body: "hi" });
  assert.equal(refused.ok, false);
  assert.match(refused.error, /does not send/i);
});

test("push stubs do not invent credentials and env example has names only", () => {
  const push = readFileSync(join(root, "src/lib/push.ts"), "utf8");
  const envExample = readFileSync(join(root, ".env.example"), "utf8");
  assert.match(push, /export const PUSH_ENV_NAMES/);
  assert.match(push, /FCM_PROJECT_ID/);
  assert.match(push, /APNS_KEY_ID/);
  assert.match(push, /VITE_FCM_VAPID_PUBLIC_KEY/);
  assert.match(push, /do not invent keys/i);
  for (const name of [
    "FEATURE_PUSH",
    "FCM_PROJECT_ID",
    "FCM_CLIENT_EMAIL",
    "FCM_PRIVATE_KEY",
    "APNS_KEY_ID",
    "APNS_TEAM_ID",
    "APNS_BUNDLE_ID",
    "APNS_KEY",
    "APNS_PRODUCTION",
    "VITE_FCM_VAPID_PUBLIC_KEY",
    "VAPID_PUBLIC_KEY",
    "VAPID_PRIVATE_KEY",
    "VAPID_SUBJECT",
  ]) {
    assert.match(envExample, new RegExp(`${name}=`));
  }
  assert.doesNotMatch(envExample, /FCM_PRIVATE_KEY=\S+/);
  assert.doesNotMatch(envExample, /APNS_KEY=\S+/);
  assert.doesNotMatch(envExample, /VAPID_PRIVATE_KEY=\S+/);
  assert.match(envExample, /^FEATURE_INAPP_CHAT=0$/m);
  assert.match(envExample, /^FEATURE_PUSH=0$/m);
  assert.match(envExample, /^FEATURE_PROVIDER_SUBSCRIPTIONS=0$/m);
  assert.match(envExample, /^FEATURE_SMS=0$/m);
  assert.match(envExample, /^FEATURE_VIDEO=0$/m);
  assert.doesNotMatch(envExample, /^FEATURE_PUSH=1$/m);
  assert.doesNotMatch(envExample, /^FEATURE_VIDEO=1$/m);
  assert.equal(FCM_LAB_NEXT_STEPS.length, 3);
  assert.equal(TWILIO_VIDEO_LAB_NEXT_STEPS.length, 3);
  assert.equal(
    FEATURE_FLAG_CATALOG.map((row) => row.key).join(","),
    "FEATURE_INAPP_CHAT,FEATURE_PUSH,FEATURE_SMS,FEATURE_VIDEO,FEATURE_PROVIDER_SUBSCRIPTIONS,SHOW_PAY_CTAS,SUBSCRIPTIONS_ENABLED,FOUNDING_BADGE_ENABLED,FEATURE_OPEN_SPOT_ALERTS,FEATURE_SPOT_OFFER_MAIL,FEATURE_OPEN_SPOTS_CHECKIN_MAIL,FEATURE_OPEN_SPOTS_CHECKIN_SMS,FEATURE_QC_HOME_DAYCARES,FEATURE_AREA_WAITLIST_ALERTS,FEATURE_POSTHOG_ERRORS,FEATURE_OPS_ALERTS,FEATURE_CRON_HEARTBEATS,FEATURE_INVOICE_REMINDERS,FEATURE_PAYMENT_DUNNING,FEATURE_MISSING_INFO_REMINDERS,FEATURE_DAYCARE_ONBOARDING,FEATURE_CLAIM_LISTING_REMINDERS,FEATURE_STALE_OPEN_SPOTS,FEATURE_POST_TOUR_FOLLOWUP,FEATURE_ENROLMENT_REVIEW,FEATURE_NEON_BACKUP,FEATURE_INSPECTION_HISTORY,FEATURE_PROVINCIAL_VACANCY_INDEX,FEATURE_REVIEW_REPORTS,FEATURE_TOUR_PIPELINE,FEATURE_NEED_CARE_FAST,FEATURE_INCLUSIVE_FILTERS,FEATURE_ECE_JOBS,FEATURE_DIGITAL_ATTENDANCE,FEATURE_STAFF_SCHEDULING,FEATURE_LEARNING_PORTFOLIOS,FEATURE_ORG_DASHBOARD,FEATURE_PRIVATE_PHOTO_FEED,FEATURE_GOV_PORTAL,FEATURE_PRODUCT_EVENTS,FEATURE_NCF_STREET,FEATURE_NCF_POINT_DISTANCE,FEATURE_PRIVATE_MEDIA,FEATURE_QR_KIOSK,FEATURE_PROVINCE_REPORTS,FEATURE_GOV_SCOPES,FEATURE_FR_CA,FEATURE_CURRICULUM_PACK,FEATURE_CURRICULUM_PACK_LIVE,FEATURE_STORY_CORNER,FEATURE_COPARENT_LINK,FEATURE_STAFF_TIMESHEETS,FEATURE_REVIEW_REPLIES,FEATURE_ENROLMENT_ESIGN,FEATURE_TAX_RECEIPTS,FEATURE_DAILY_LOGS,FEATURE_TOUR_CALENDAR,FEATURE_FAMILY_VAULT,FEATURE_CENTRE_DOCUMENTS,FEATURE_UNIFIED_INBOX,FEATURE_VOICE,FEATURE_PICKUP_CONTACTS,FEATURE_PARENT_AGREEMENT,FEATURE_WAITLIST_TOOLS,FEATURE_AGE_OPEN_SPOTS,FEATURE_CHILD_CHECKIN,FEATURE_HOST_LISTING,FEATURE_MEAL_PLANNING,FEATURE_DEV_OBSERVATIONS,FEATURE_STAFF_PD,FEATURE_MAINTENANCE_CHECKLISTS,FEATURE_CLEANING_CHECKLISTS,FEATURE_QUICKBOOKS_EXPORT,FEATURE_TAP_TO_PAY,FEATURE_ATTENDANCE_BILLING,FEATURE_PAYROLL,FEATURE_SUBSIDY_BILLING,FEATURE_OFFLINE_CHECKIN,FEATURE_AMAZON_ADM,FEATURE_LOGIN_AMAZON,FEATURE_FIRE_KIOSK,FEATURE_ALEXA_SKILL,FEATURE_CHILD_PORTFOLIO_GATE,FEATURE_COPARENT_EMAIL,FEATURE_CARE_REMINDERS,FEATURE_UNIFIED_ALERTS,FEATURE_UNIFIED_ALERTS_LIVE,FEATURE_PROVIDER_INSIGHTS,FEATURE_RANKING_V2,FEATURE_SUPPORT_CHAT,FEATURE_SUPPORT_SMS_REPLY,FEATURE_LIVE_SUPPORT_CHAT,FEATURE_SUPPORT_SMS_ALERT,FEATURE_TOP_RATED_BADGE,FEATURE_MOBILE_SEARCH_V2,FEATURE_UI_AIRBNB_V1,FEATURE_FR_AUTH_QC,FEATURE_FAMILY_BULK_MAIL,FEATURE_LIST_CSV,FEATURE_LICENCE_TYPE_FILTER,FEATURE_MULTI_CHILD_SEARCH,FEATURE_VACANCY_FRESHNESS,FEATURE_FEE_DISPLAY_GATE,FEATURE_FAMILY_INVITE,FEATURE_CENTRE_LEAD_TRACKER,FEATURE_CENTRE_CRM_PIPELINE,FEATURE_CENTRE_CRM_WORKFLOWS,FEATURE_CENTRE_API,FEATURE_CUSTODY_ORDERS,FEATURE_OPERATOR_PACKS,FEATURE_EXTRA_DAYS,FEATURE_THIRD_PARTY_PAYER,FEATURE_WALKIN_LEADS,FEATURE_PROGRAM_WAITLIST,FEATURE_WAITLIST_OFFERS,FEATURE_FORM_STATUS,FEATURE_FAMILY_NEWSFEED,FEATURE_MEDIA_CONSENT,FEATURE_PICKUP_VERIFY,FEATURE_EMERGENCY_ROLL,FEATURE_ARRIVAL_NOTES,FEATURE_TOILETING_LOG,FEATURE_ALLERGEN_MENU,FEATURE_ALLERGY_BADGE,FEATURE_INCIDENT_SHARE,FEATURE_INCIDENT_EXPORT,FEATURE_CHILD_PORTFOLIO,FEATURE_CREDENTIAL_FILES,FEATURE_CREDENTIAL_REMINDERS,FEATURE_SCREENING_DOCS,FEATURE_SCREENING_STATUS,FEATURE_BG_CHECK_GUIDE,FEATURE_BG_CHECK_RECORDS,FEATURE_BG_CHECK_ATTESTATION,FEATURE_CENTRE_SWITCHER,FEATURE_BILLING_ONLY_ROLE,FEATURE_FAMILY_MESSAGING_DENY,FEATURE_REVENUE_REPORT,FEATURE_PDF_EXPORT,FEATURE_AUDIT_LOG,FEATURE_SECURITY_PAGE,FEATURE_PRIVACY_REQUESTS,FEATURE_START_DATE_SEARCH,FEATURE_LEAD_CSV,FEATURE_LEAD_TEMPLATES,FEATURE_CUSTOM_ROLES,FEATURE_STAFF_MESSAGES,FEATURE_NATIVE_PUSH,FEATURE_PTO,FEATURE_SPLIT_PAYERS,FEATURE_ACCOUNT_CREDITS,FEATURE_MEDICATION_LOG,FEATURE_SITE_TRANSFER,FEATURE_FILLABLE_PDF,FEATURE_ADMISSION_PACKET,FEATURE_STAFF_MOBILE,FEATURE_LATE_FEE,FEATURE_CWELCC_MATH,FEATURE_VIDEO_SHARE,FEATURE_MILESTONES,FEATURE_CREDENTIAL_RENEWAL,FEATURE_RULES_BADGE,FEATURE_FORM_SMS,FEATURE_EMERGENCY_SMS,FEATURE_TRANSLATION_UI,FEATURE_OVERTIME,FEATURE_CARD_PAY,FEATURE_AUTOPAY,FEATURE_PAD,FEATURE_MANDATORY_AUTOPAY,FEATURE_REFUNDS,FEATURE_CCFRI,FEATURE_AB_GRANT,FEATURE_PAYOUT_STATUS,FEATURE_MUNI_STATS,FEATURE_PUBLIC_API,FEATURE_PARENT_ABSENCE,FEATURE_EVENT_RSVP,FEATURE_IMMUNIZATION_FILE,FEATURE_CENTRE_MINISITE,FEATURE_ROOM_FORECAST,FEATURE_FIRST_RUN_ONBOARDING,FEATURE_AI_TOUR_FOLLOWUP,FEATURE_AI_PHONE_RECEPTION,FEATURE_AI_LEAD_SCORE,FEATURE_AI_WAITLIST_FILL,FEATURE_AI_POST_WRITER,FEATURE_AI_DAILY_UPDATE,FEATURE_AI_REVIEW_REQUEST,FEATURE_AI_SMART_STAFFING,FEATURE_APPLE_LIVE_ACTIVITIES,FEATURE_APPLE_APP_SHORTCUTS,FEATURE_ANDROID_HOME_WIDGET,FEATURE_TOUR_DAY_CARD,FEATURE_APPLE_HOME_WIDGET,FEATURE_PLAY_IN_APP_UPDATES,FEATURE_PLAY_APP_SHORTCUTS,FEATURE_PLAY_INTEGRITY,FEATURE_MS_SHARE_TARGET,FEATURE_MS_PROTOCOL_HANDLERS,FEATURE_MS_WIDGETS,FEATURE_MS_SHORTCUTS,FEATURE_MS_BADGING,FEATURE_MS_STORE_LINK,FEATURE_SAMSUNG_STORE_LINK,FEATURE_SAMSUNG_PUSH_FALLBACK,FEATURE_HUAWEI_ALERT_PUSH,FEATURE_HUAWEI_APP_LINKING,FEATURE_HUAWEI_IN_APP_REVIEW,FEATURE_HUAWEI_APPGALLERY_LINK,FEATURE_AMAZON_STORE_DEEP_LINK,FEATURE_PERSISTENT_SESSIONS,FEATURE_HOST_TODAY,FEATURE_ADMIN_SAVED_FILTERS,FEATURE_GOV_FILTERED_EXPORT,FEATURE_OWNER_REPLY_TEMPLATES,FEATURE_SAVED_CENTRE_AGE_ALERTS,FEATURE_SEARCH_MEMORY,FEATURE_COMPARE_PARENT_FEE,FEATURE_PROVIDER_PAYROLL,FEATURE_PROVIDER_BOOKS,FEATURE_XERO_SYNC,FEATURE_PAYROLL_ALERTS,FEATURE_PAYROLL_ALERTS_LIVE,FEATURE_PAYROLL_SLIP_XML,FEATURE_STAFF_JOB_BOARD,FEATURE_OFFLINE_QUEUE,FEATURE_JURISDICTION_IN,FEATURE_AUTO_MONTHLY_BILLS,FEATURE_AUTO_MONTHLY_BILLS_LIVE",
  );
  assert.equal(FEATURE_FLAG_CATALOG.find((row) => row.key === "FEATURE_GOV_PORTAL")?.defaultOn, false);
  assert.equal(FEATURE_FLAG_CATALOG.find((row) => row.key === "FEATURE_PUSH")?.defaultOn, false);
  assert.equal(FEATURE_FLAG_CATALOG.find((row) => row.key === "FEATURE_VIDEO")?.defaultOn, false);
});

test("admin chat lab is registered, admin-gated, and honest", () => {
  const route =
    readFileSync(join(root, "src/routes/admin-chat.tsx"), "utf8") +
    "\n" +
    readFileSync(join(root, "src/components/admin-chat-page.tsx"), "utf8");
  const tree = readFileSync(join(root, "src/routeTree.gen.ts"), "utf8");
  const send = readFileSync(join(root, "src/lib/server/push.server.ts"), "utf8");
  const client = readFileSync(join(root, "src/lib/push-client.ts"), "utf8");
  assert.match(route, /createFileRoute\("\/admin-chat"\)/);
  assert.match(route, /canVisitDesk\(session\.desks, "admin", session\.role\)/);
  assert.match(route, /CHAT_SCAFFOLD_MESSAGE/);
  assert.match(route, /FEATURE_SMS/);
  assert.match(route, /FEATURE_VIDEO/);
  assert.match(route, /Programmable SMS/);
  assert.match(route, /Production blocked|Preview override|channelState/);
  assert.match(route, /Scaffold/);
  assert.match(route, /Coming soon/);
  assert.match(route, /Chat composer \(disabled\)/);
  assert.match(route, /FEATURE_FLAG_CATALOG/);
  assert.match(route, /FCM_LAB_NEXT_STEPS/);
  assert.match(route, /TWILIO_VIDEO_LAB_NEXT_STEPS/);
  assert.match(route, /from "@\/lib\/server\/chat-scaffold"/);
  assert.doesNotMatch(route, /\.server['"]/);
  assert.doesNotMatch(route, /chat-scaffold\.server/);
  assert.match(tree, /from '\.\/routes\/admin-chat'/);
  assert.match(tree, /id:\s*'\/admin-chat'/);
  assert.match(send, /PUSH_SCAFFOLD_MESSAGE/);
  assert.doesNotMatch(send, /fcm\.googleapis\.com|api\.push\.apple\.com/);
  assert.match(readFileSync(join(root, "src/lib/server/push-send.ts"), "utf8"), /fcm\.googleapis\.com/);
  assert.match(client, /registerPushDevice/);
  assert.match(readFileSync(join(root, "docs/push.md"), "utf8"), /FEATURE_PUSH/);
  assert.match(readFileSync(join(root, "docs/flags.md"), "utf8"), /POSTHOG_FLAGS_KEY/);
  assert.match(readFileSync(join(root, "docs/chat.md"), "utf8"), /disabled composer/i);
  assert.match(readFileSync(join(root, "docs/chat.md"), "utf8"), /Production vs Preview/);
  assert.match(route, /docs\/flags\.md/);
  assert.match(route, /docs\/chat\.md/);
  assert.match(readFileSync(join(root, "src/lib/chat-scaffold.ts"), "utf8"), /not Stream, not Sendbird/);
});
