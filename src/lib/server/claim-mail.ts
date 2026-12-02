import { ADMIN_EMAIL } from "@/lib/server/notify";
import { sendTransactionalMail } from "@/lib/transactional-mail";
import { claimCodeMail, claimUnmatchedMail } from "@/lib/account-mail-templates";
import { isAdminOnlyListing } from "@/lib/listing-visibility";

function maskEmail(email: string) {
  return email.replace(/(^.).*(@.*$)/, "$1•••$2");
}

/** Email when a claim code does not match. Never include a code. */
async function claimMailFrench(to: string, french: boolean | undefined): Promise<boolean> {
  if (french !== undefined) return french;
  try {
    const { frenchAuthMailForEmail } = await import("@/lib/server/fr-auth-mail.server");
    return await frenchAuthMailForEmail(to);
  } catch {
    return false;
  }
}

export async function sendClaimUnmatchedEmail(input: { to: string; centreName: string; french?: boolean }) {
  const to = input.to.trim().toLowerCase();
  if (!to || !to.includes("@")) return { status: "skipped" as const };
  const centre = input.centreName.trim() || "the centre";
  const text = `We couldn't verify this claim yet for ${centre}.\n\nYou can upload the provincial licence on the claim page. KidEase still reviews every claim before the listing goes live.\n\nIf you did not start this claim, you can ignore this email.`;
  const html = `<!doctype html>
<html><body style="font-family:Plus Jakarta Sans,Segoe UI,sans-serif;background:#f6f3ee;color:#1c2438;padding:24px;">
  <table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#fffcf8;border:1px solid #e3ddd3;border-radius:16px;">
    <tr><td style="padding:28px;">
      <p style="margin:0;font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:#5c6578;">KidEase</p>
      <h1 style="margin:12px 0 0;font-size:22px;line-height:1.3;">We couldn't verify this claim yet</h1>
      <p style="margin:16px 0 0;">We couldn't match the code for ${centre}. Upload the provincial licence and we will review it. The listing stays off until that review is done.</p>
    </td></tr>
  </table>
</body></html>`;
  const unmatched = claimUnmatchedMail({ locale: (await claimMailFrench(to, input.french)) ? "fr" : "en", centreName: centre });
  const result = await sendTransactionalMail({
    purpose: "claim",
    to,
    subject: unmatched.subject,
    text,
    html,
    replyTo: ADMIN_EMAIL,
    aboutTestListing: isAdminOnlyListing({ name: centre }),
    branded: unmatched.branded,
  });
  return { status: result.status };
}

/** Email the listing-claim code. Never log the code. */
export async function sendClaimCodeEmail(input: { to: string; code: string; centreName: string; french?: boolean }) {
  const to = input.to.trim().toLowerCase();
  if (!to || !to.includes("@")) throw new Error("This account has no email for a claim code.");
  const centre = input.centreName.trim() || "your centre";
  const text = `Your KidEase claim code for ${centre} is ${input.code}.\n\nEnter this code on the claim page to verify you manage the listing. If you did not start a claim, you can ignore this email.`;
  const html = `<!doctype html>
<html><body style="font-family:Plus Jakarta Sans,Segoe UI,sans-serif;background:#f6f3ee;color:#1c2438;padding:24px;">
  <table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#fffcf8;border:1px solid #e3ddd3;border-radius:16px;">
    <tr><td style="padding:28px;">
      <p style="margin:0;font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:#5c6578;">KidEase</p>
      <h1 style="margin:12px 0 0;font-size:28px;letter-spacing:.12em;">${input.code}</h1>
      <p style="margin:16px 0 0;color:#5c6578;">Enter this code on the claim page, then upload the provincial licence. KidEase still reviews the claim before the listing goes live.</p>
    </td></tr>
  </table>
</body></html>`;
  const codeMail = claimCodeMail({
    locale: (await claimMailFrench(to, input.french)) ? "fr" : "en",
    centreName: input.centreName,
    code: input.code,
  });
  const result = await sendTransactionalMail({
    purpose: "claim",
    to,
    subject: codeMail.subject,
    text,
    html,
    replyTo: ADMIN_EMAIL,
    aboutTestListing: isAdminOnlyListing({ name: centre }),
    branded: codeMail.branded,
  });
  if (result.status === "logged") console.info("[kidease-claim] code emailed to registered inbox");
  return { status: result.status, emailed: maskEmail(to) };
}
