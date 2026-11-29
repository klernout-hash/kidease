import { certExpirySend } from "./cert-expiry.ts";
import { CERT_DUE_DAYS, certStatus } from "./staff-certs.ts";
import { allows, type StaffGrants } from "./staff-permissions.ts";

export function suggestedTrainingItems() {
  return [
    ["first_aid_cpr", "Standard First Aid and CPR Level C", "Secourisme général et RCR de niveau C"],
    ["anaphylaxis", "Anaphylaxis", "Anaphylaxie"],
    ["safe_sleep", "Safe sleep", "Sommeil sécuritaire"],
    ["duty_to_report", "Duty to report child abuse", "Obligation de signaler la maltraitance d’un enfant"],
    ["whmis", "WHMIS 2015", "SIMDUT 2015"],
    ["food_handler", "Food handler training", "Formation en manipulation des aliments"],
    ["licensing_refresher", "Licensing refresher", "Mise à jour sur les permis de garde"],
    ["medication", "Medication administration", "Administration de médicaments"],
  ].map(([kind, labelEn, labelFr]) => ({ kind, labelEn, labelFr, status: "suggestion" as const }));
}

export type VaultCertificate = {
  id: string;
  userId: string;
  kind: string;
  provider: string;
  issuedOn: string;
  expiresOn: string | null;
  fileR2Key: string | null;
  verifiedBy: string | null;
  verifiedAt: string | null;
};

export type CertificateShare = {
  certificateId: string;
  daycareId: string;
  sharedAt: string;
  revokedAt: string | null;
};

const labels = {
  en: { done: "Done", expiring: "Expiring", expired: "Expired", missing: "Missing", noFile: "Recorded, no file" },
  fr: { done: "Terminé", expiring: "Expire bientôt", expired: "Expiré", missing: "Manquant", noFile: "Enregistré, sans fichier" },
};

export function vaultItemStatus({
  certificate,
  locale,
  now,
}: {
  // The selected certificate for this staff member and training item.
  certificate?: VaultCertificate | null;
  locale: keyof typeof labels;
  now: Date;
}) {
  const expiry = certStatus(certificate?.expiresOn, now);
  const certified = Boolean(certificate?.fileR2Key && certificate.verifiedBy && certificate.verifiedAt);
  let status: "done" | "expiring" | "expired" | "missing" = "missing";
  if (certificate && expiry === "expired") status = "expired";
  else if (certificate && expiry === "due") status = "expiring";
  else if (certified) status = "done";
  return {
    status,
    label: certificate && !certificate.fileR2Key ? labels[locale].noFile : labels[locale][status],
    certified,
  };
}

// Pass the authenticated user's ID and the certificate retrieved by ID.
export function ownCertificateStatus(enabled: boolean, userId: string, certificate?: VaultCertificate | null): 200 | 404 {
  return enabled && userId && certificate?.userId === userId ? 200 : 404;
}

// Resolve centre access separately before calling this predicate.
export function isCertificateSharedWithCentre(
  enabled: boolean,
  certificateId: string,
  daycareId: string,
  shares: readonly CertificateShare[],
): boolean {
  return enabled && shares.some((share) => share.certificateId === certificateId &&
    share.daycareId === daycareId && Boolean(share.sharedAt) && share.revokedAt === null);
}

type VaultRole = "staff" | "owner" | "manager" | "admin" | "gov" | "guest" | "parent" | "enrolled" | "unenrolled";

export function trainingExpiries({
  enabled,
  role,
  grants,
}: {
  enabled: boolean;
  // Resolve owner and manager roles against the requested centre.
  role: VaultRole;
  grants?: StaffGrants;
}): 200 | 403 | 404 {
  if (!enabled) return 404;
  if (role === "owner" || (role === "manager" && grants && allows(grants, "documents", "view"))) return 200;
  return role === "staff" || role === "manager" ? 403 : 404;
}

const reminderSlots = [["d60", CERT_DUE_DAYS], ["d30", 30], ["d7", 7]] as const;

export function planCertificateReminders(enabled: boolean, certificate: Pick<VaultCertificate, "id" | "expiresOn">) {
  if (!enabled || !certificate.expiresOn || !/^\d{4}-\d{2}-\d{2}$/.test(certificate.expiresOn)) return [];
  const expiry = new Date(`${certificate.expiresOn}T00:00:00.000Z`);
  if (!Number.isFinite(expiry.getTime()) || expiry.toISOString().slice(0, 10) !== certificate.expiresOn) return [];

  // Persist by (certificateId, slot) when a reminder job is wired up.
  return reminderSlots.map(([slot, days]) => ({
    certificateId: certificate.id,
    slot,
    plannedAt: new Date(expiry.getTime() - days * 86_400_000).toISOString(),
    channel: "in_app" as const,
    email: certExpirySend(),
  }));
}
