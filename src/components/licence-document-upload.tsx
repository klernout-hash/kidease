import { useRef, useState } from "react";
import { toast } from "sonner";
import { intlLocale } from "@/lib/languages";
import { LICENCE_UPLOAD_ACCEPT, LICENCE_UPLOAD_MAX_BYTES, type LicenceDocumentState } from "@/lib/licence-document";
import { uploadLicenceDocument } from "@/lib/server/licence-document";
import { useCopy } from "@/lib/use-copy";

function longDate(iso: string | null, locale: string): string {
  if (!iso) return "";
  const at = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(at.getTime())) return iso;
  return at.toLocaleDateString(intlLocale(locale), { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("read"));
    reader.readAsDataURL(file);
  });
}

/**
 * The centre uploads its licence. KidEase reads the expiry date from the file and shows it
 * greyed out: the centre cannot type or change it. The listing changes only after a
 * KidEase reviewer approves the document.
 */
export function LicenceDocumentUpload({
  daycareId,
  state,
  onChanged,
}: {
  daycareId: string;
  state: LicenceDocumentState;
  onChanged: (next: LicenceDocumentState) => void;
}) {
  const { t, locale } = useCopy();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const latest = state.latest;
  const dateId = `licence-doc-date-${daycareId}`;

  const send = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > LICENCE_UPLOAD_MAX_BYTES) {
      toast.error(t("licenceDocTooBig"));
      return;
    }
    setBusy(true);
    try {
      const dataUrl = await readAsDataUrl(file);
      const result = await uploadLicenceDocument({ data: { daycareId, dataUrl, mime: file.type, filename: file.name } });
      onChanged(result.state);
    } catch (err) {
      toast.error(err instanceof Error && err.message && err.message !== "read" ? err.message : t("licenceDocFailed"));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div className="mt-4 rounded-lg bg-surface p-4 ring-1 ring-border" data-ke="licence-document">
      <p className="font-medium">{t("licenceDocTitle")}</p>
      <p className="mt-1 text-sm text-muted">{t("licenceDocLead")}</p>

      {latest ? (
        <div className="mt-3 space-y-2" data-ke="licence-document-latest" data-review={latest.reviewStatus}>
          {latest.expiresOn ? (
            <label htmlFor={dateId} className="block text-sm">
              {latest.reviewStatus === "approved" ? t("trustLicenseExpiry") : t("licenceDocReadDate")}
              <input
                id={dateId}
                type="text"
                readOnly
                disabled
                aria-readonly="true"
                value={longDate(latest.expiresOn, locale)}
                className="mt-1 h-11 w-full cursor-not-allowed rounded-md border border-border bg-surface-2 px-3 text-muted"
                data-ke="licence-document-date"
              />
            </label>
          ) : latest.reviewStatus === "pending" ? (
            <p className="text-sm" data-ke="licence-document-no-date">
              {t("licenceDocNoDate")}
            </p>
          ) : null}
          <p className="text-sm text-muted" role="status" data-ke="licence-document-status">
            {latest.reviewStatus === "approved"
              ? t("licenceDocApproved")
              : latest.reviewStatus === "rejected"
                ? t("licenceDocRejected").replace("{reason}", latest.reviewReason || "")
                : t("licenceDocPending")}
          </p>
        </div>
      ) : null}

      <div className="mt-3">
        <label htmlFor={`licence-doc-file-${daycareId}`} className="block text-sm">
          {t("licenceDocChoose")}
        </label>
        <input
          ref={input}
          id={`licence-doc-file-${daycareId}`}
          type="file"
          accept={LICENCE_UPLOAD_ACCEPT}
          disabled={busy}
          onChange={(event) => void send(event.target.files?.[0])}
          className="mt-1 block w-full text-sm file:me-3 file:min-h-11 file:rounded-full file:border-0 file:bg-primary file:px-4 file:text-sm file:font-semibold file:text-primary-fg"
          data-ke="licence-document-file"
        />
        {busy ? (
          <p className="mt-2 text-sm text-muted" role="status" data-ke="licence-document-busy">
            {t("licenceDocUploading")}
          </p>
        ) : null}
      </div>
    </div>
  );
}
