/**
 * Mail a claimant gets when KidEase decides on their listing claim. English and French;
 * the other language packs add a localized subject in src/lib/server/admin-centres.ts.
 */
export type ClaimDecision = "approve" | "decline" | "waiting" | "needs_docs";

/** Claim decision mail in the claimant's saved language. French copy; other packs get a localized subject line. */
export function decisionCopy(decision: ClaimDecision, name: string, locale: "en" | "fr" = "en") {
  if (locale === "fr") return decisionCopyFr(decision, name);
  return decisionCopyEn(decision, name);
}

function decisionCopyFr(decision: ClaimDecision, name: string) {
  if (decision === "needs_docs") {
    return {
      subject: `${name} : un document est requis avant l’approbation`,
      text: `Bonjour,\n\nNous avons examiné la demande pour ${name}. La fiche n’est pas encore en ligne.\nRépondez avec le document manquant (permis, vérification ou premiers soins) et nous l’examinerons de nouveau.\n\nVotre tableau de bord reste accessible : https://kidease.ca/fr/provider`,
    };
  }
  if (decision === "approve") {
    return {
      subject: `${name} est en ligne sur KidEase`,
      text: `Bonjour,\n\nVotre fiche pour ${name} est approuvée et en ligne sur KidEase.\nLes parents peuvent vous trouver, demander une place et vous écrire dans l’app.\n\nOuvrir votre tableau de bord : https://kidease.ca/fr/provider\n\nSi quelque chose doit être corrigé, répondez à ce courriel ou modifiez la fiche dans votre tableau de bord.`,
    };
  }
  if (decision === "decline") {
    return {
      subject: `Mise à jour pour ${name} : fiche KidEase`,
      text: `Bonjour,\n\nNous avons examiné la demande pour ${name} et ne pouvons pas la publier sur KidEase pour le moment.\nLa fiche n’est pas ouverte aux demandes des parents.\n\nSi vous pensez qu’il s’agit d’une erreur, ou si vous avez un permis à envoyer, répondez à ce courriel.`,
    };
  }
  return {
    subject: `${name} est en cours d’examen chez KidEase`,
    text: `Bonjour,\n\nVotre fiche pour ${name} est sur la liste d’examen de KidEase.\nElle n’est pas encore ouverte aux demandes des parents. Nous vous écrirons dès qu’elle sera approuvée ou s’il nous faut autre chose.\n\nVotre tableau de bord reste accessible : https://kidease.ca/fr/provider`,
  };
}

function decisionCopyEn(decision: ClaimDecision, name: string) {
  if (decision === "needs_docs") {
    return {
      subject: `${name} needs a document before KidEase can approve it`,
      text: `Hi,\n\nWe reviewed the claim for ${name}. It is not live yet.\nPlease reply with the missing document (licence, screening, or first aid) and we will take another look.\n\nYou can still open the provider dashboard: https://kidease.ca/provider`,
    };
  }
  if (decision === "approve") {
    return {
      subject: `${name} is live on KidEase`,
      text: `Hi,\n\nYour listing for ${name} has been approved and is now live on KidEase.\nParents can find you in search, request a spot, and message you in-app.\n\nOpen your dashboard: https://kidease.ca/provider\n\nIf anything on the listing needs a correction, reply to this email or update it from the provider dashboard.`,
    };
  }
  if (decision === "decline") {
    return {
      subject: `Update on ${name}: KidEase listing`,
      text: `Hi,\n\nWe reviewed the claim for ${name} and are not able to publish it on KidEase at this time.\nThe listing is not live for parent requests.\n\nIf you think this is a mistake, or you have a licence document to send, reply to this email and we will take another look.`,
    };
  }
  return {
    subject: `${name} is in review at KidEase`,
    text: `Hi,\n\nYour listing for ${name} is on the KidEase review list.\nIt is not live for parent requests yet. We will email you as soon as it is approved or if we need anything else.\n\nYou can still open the provider dashboard: https://kidease.ca/provider`,
  };
}

