/**
 * Account mail copy (verify email, password reset, claim codes), EN and FR.
 * Pure: no DB, no env. Senders in src/lib/server/* pick the locale and pass
 * the result to sendTransactionalMail. One button, signed by the KidEase team,
 * no marketing. scripts/transactional-email-snapshots.test.mjs renders each one.
 */
import type { BrandedEmailInput } from "./email-layout.ts";
import { NOT_LIVE_UNTIL_VERIFIED_EN, NOT_LIVE_UNTIL_VERIFIED_FR, VERIFY_EMAIL_SUBJECT, VERIFY_EMAIL_SUBJECT_FR } from "./signup-user-mail.ts";

export type AccountMailLocale = "en" | "fr";
export type AccountMail = { subject: string; text: string; branded: BrandedEmailInput };

function first(name: string | null | undefined): string {
  return String(name || "").replace(/\s+/g, " ").trim().split(" ")[0]?.slice(0, 60) || "";
}

function greeting(name: string | null | undefined, l: AccountMailLocale): string {
  const n = first(name);
  if (l === "fr") return n ? `Bonjour ${n},` : "Bonjour,";
  return n ? `Hi ${n},` : "Hi there,";
}

function httpsOnly(url: string): boolean {
  return /^https:\/\//i.test(url);
}

/** Text part: greeting, paragraphs, then "Button label: link". */
function textOf(greet: string | null, lines: string[], cta?: { label: string; href: string }): string {
  return [...(greet ? [greet, ""] : []), ...lines.flatMap((line) => [line, ""]), ...(cta ? [`${cta.label}: ${cta.href}`] : [])]
    .join("\n")
    .trim();
}

export function verifyEmailMail(input: {
  locale: AccountMailLocale;
  url: string;
  name?: string | null;
  /** Providers are told the listing is not live until verified. */
  notLiveLine?: boolean;
}): AccountMail {
  const fr = input.locale === "fr";
  const subject = fr ? VERIFY_EMAIL_SUBJECT_FR : VERIFY_EMAIL_SUBJECT;
  const greet = greeting(input.name, input.locale);
  const lines = [
    fr ? "Merci de vous être inscrit à KidEase." : "Thanks for signing up with KidEase.",
    ...(input.notLiveLine ? [fr ? NOT_LIVE_UNTIL_VERIFIED_FR : NOT_LIVE_UNTIL_VERIFIED_EN] : []),
    fr
      ? "Confirmez ce courriel pour que nous puissions vous joindre au sujet de votre compte."
      : "Please verify this email so we can reach you about your account.",
  ];
  const note = fr
    ? "Le lien expire dans environ 24 heures. Si vous n’avez pas créé de compte KidEase, ignorez ce courriel."
    : "The link expires in about 24 hours. If you did not create a KidEase account, you can ignore this email.";
  const cta = { label: fr ? "Confirmer mon courriel" : "Verify my email", href: input.url };
  return {
    subject,
    text: textOf(greet, [...lines, note], cta),
    branded: {
      locale: fr ? "fr" : "en",
      preheader: fr ? "Un clic pour confirmer votre courriel." : "One tap to verify your email.",
      heading: fr ? "Confirmez votre courriel" : "Verify your email",
      recipientName: input.name,
      blocks: [...lines.map((text) => ({ kind: "p" as const, text })), { kind: "note", text: note }],
      cta: httpsOnly(input.url) ? cta : undefined,
      reason: fr
        ? "Vous recevez ce message parce qu’un compte KidEase a été créé avec ce courriel."
        : "You’re getting this because a KidEase account was created with this email.",
    },
  };
}

export function passwordResetMail(input: { locale: AccountMailLocale; url: string }): AccountMail {
  const fr = input.locale === "fr";
  const subject = fr ? "Réinitialisez votre mot de passe KidEase" : "Reset your KidEase password";
  const lines = [
    fr
      ? "Utilisez le bouton ci-dessous pour choisir un nouveau mot de passe. Le lien expire dans environ une heure."
      : "Use the button below to choose a new password. The link expires in about an hour.",
  ];
  const note = fr
    ? "Si vous n’avez pas demandé ceci, ignorez ce courriel. Votre mot de passe ne change pas."
    : "If you did not ask for this, ignore this email. Your password stays the same.";
  const cta = { label: fr ? "Choisir un nouveau mot de passe" : "Choose a new password", href: input.url };
  return {
    subject,
    text: textOf(null, [...lines, note], cta),
    branded: {
      locale: fr ? "fr" : "en",
      preheader: fr ? "Le lien expire dans environ une heure." : "The link expires in about an hour.",
      heading: fr ? "Réinitialiser votre mot de passe" : "Reset your password",
      blocks: [...lines.map((text) => ({ kind: "p" as const, text })), { kind: "note", text: note }],
      cta: httpsOnly(input.url) ? cta : undefined,
      reason: fr
        ? "Vous recevez ce message parce qu’une réinitialisation du mot de passe a été demandée pour ce courriel."
        : "You’re getting this because a password reset was requested for this email.",
    },
  };
}

export function claimCodeMail(input: { locale: AccountMailLocale; centreName: string; code: string }): AccountMail {
  const fr = input.locale === "fr";
  const centre = String(input.centreName || "").trim() || (fr ? "votre centre" : "your centre");
  const subject = fr ? `Votre code KidEase pour ${centre}` : `Your KidEase claim code for ${centre}`;
  const lines = [
    fr
      ? "Entrez ce code sur la page de prise en charge pour confirmer que vous gérez cette fiche. KidEase vérifie chaque demande avant la mise en ligne."
      : "Enter this code on the claim page to confirm you manage this listing. KidEase still reviews every claim before the listing goes live.",
  ];
  const note = fr ? "Si vous n’avez pas commencé de demande, ignorez ce courriel." : "If you did not start a claim, you can ignore this email.";
  return {
    subject,
    text: textOf(null, [fr ? `Votre code : ${input.code}` : `Your code: ${input.code}`, ...lines, note]),
    branded: {
      locale: fr ? "fr" : "en",
      preheader: fr ? `Votre code pour ${centre}` : `Your code for ${centre}`,
      heading: fr ? `Code de prise en charge pour ${centre}` : `Claim code for ${centre}`,
      blocks: [{ kind: "code", text: input.code }, ...lines.map((text) => ({ kind: "p" as const, text })), { kind: "note", text: note }],
      // Codes carry no sign-off and no button: the code is the one action.
      signoff: false,
      reason: fr
        ? "Vous recevez ce message parce qu’une demande de prise en charge a été commencée avec ce courriel."
        : "You’re getting this because a listing claim was started with this email.",
    },
  };
}

export function claimUnmatchedMail(input: { locale: AccountMailLocale; centreName: string; claimUrl?: string }): AccountMail {
  const fr = input.locale === "fr";
  const centre = String(input.centreName || "").trim() || (fr ? "le centre" : "the centre");
  const subject = fr ? "Nous n’avons pas encore pu vérifier cette demande" : "We couldn't verify this claim yet";
  const lines = [
    fr ? `Le code ne correspondait pas pour ${centre}.` : `The code did not match for ${centre}.`,
    fr
      ? "Vous pouvez téléverser le permis provincial sur la page de prise en charge. KidEase vérifie chaque demande avant la mise en ligne."
      : "You can upload the provincial licence on the claim page. KidEase still reviews every claim before the listing goes live.",
  ];
  const note = fr ? "Si vous n’avez pas commencé cette demande, ignorez ce courriel." : "If you did not start this claim, you can ignore this email.";
  const cta =
    input.claimUrl && httpsOnly(input.claimUrl)
      ? { label: fr ? "Téléverser le permis" : "Upload the licence", href: input.claimUrl }
      : undefined;
  return {
    subject,
    text: textOf(null, [...lines, note], cta),
    branded: {
      locale: fr ? "fr" : "en",
      preheader: fr ? "Téléversez le permis pour continuer." : "Upload the licence to continue.",
      heading: subject,
      blocks: [...lines.map((text) => ({ kind: "p" as const, text })), { kind: "note", text: note }],
      cta,
      reason: fr
        ? "Vous recevez ce message parce qu’une demande de prise en charge a été commencée avec ce courriel."
        : "You’re getting this because a listing claim was started with this email.",
    },
  };
}
