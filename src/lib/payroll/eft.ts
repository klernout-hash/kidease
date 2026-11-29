import { decideBuildEftFile } from "./access.ts";
import type { ApprovedStub } from "./stubs.ts";

export const eftBanner = {
  en: "Upload this file in your bank's business portal. KidEase does not send money.",
  fr: "Téléversez ce fichier dans le portail d'affaires de votre banque. KidEase n'envoie pas d'argent.",
};
export const paperChequeLabel = { en: "Paper cheque", fr: "Chèque papier" };

export function buildEftFile(input: {
  role: string | null;
  period: { id: string; status: string };
  stubs: readonly Pick<ApprovedStub, "id" | "periodId" | "personId" | "netCents">[];
  hasDepositDetails: ReadonlySet<string>;
  locale: "en" | "fr";
}) {
  if (decideBuildEftFile(input.role) === 404) return { status: 404 as const };
  if (input.period.status !== "approved") return { status: 409 as const, reason: "unapproved_period" as const };

  const credits: { stubId: string; employeeId: string; netCents: number }[] = [];
  const paperCheques: { employeeId: string; label: string }[] = [];
  const seenStubs = new Set<string>();
  let approvedNetCents = 0;
  let trailerTotalCents = 0;
  for (const stub of input.stubs) {
    if (stub.periodId !== input.period.id || seenStubs.has(stub.id)
      || !Number.isSafeInteger(stub.netCents) || stub.netCents < 0) {
      return { status: 409 as const, reason: "invalid_stub" as const };
    }
    seenStubs.add(stub.id);
    approvedNetCents += stub.netCents;
    if (input.hasDepositDetails.has(stub.personId)) {
      credits.push({ stubId: stub.id, employeeId: stub.personId, netCents: stub.netCents });
      trailerTotalCents += stub.netCents;
    } else {
      paperCheques.push({ employeeId: stub.personId, label: paperChequeLabel[input.locale] });
    }
  }
  if (!Number.isSafeInteger(approvedNetCents) || trailerTotalCents !== approvedNetCents) {
    return { status: 409 as const, reason: "trailer_mismatch" as const, paperCheques };
  }
  return { status: 200 as const, credits, paperCheques, trailerTotalCents, banner: eftBanner[input.locale] };
}
