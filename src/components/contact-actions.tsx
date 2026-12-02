import { Mail, MessageSquare, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { canText, formatPhone, mailtoHref, smsHref, telHref } from "@/lib/contact-links";
import { fill, nativeFeelCopy } from "@/lib/native-feel-copy";
import { documentUiPlatform } from "@/lib/ui-platform";
import { useCopy } from "@/lib/use-copy";
import { cn } from "@/lib/utils";

export type ContactKind = "call" | "text" | "email";

/**
 * Call, Text and Email buttons that open the phone's own Phone, Messages and
 * Mail apps (tel:, sms:, mailto:). KidEase has no dialer of its own.
 * Text shows only for a number that can take a text (no extension, not
 * toll-free). `textBody` prefills the message.
 */
export function ContactActions({
  phone,
  email,
  name,
  textBody,
  emailSubject,
  showNumber = false,
  className,
  onAction,
}: {
  phone?: string | null;
  email?: string | null;
  /** Who you are calling, for the screen-reader label. */
  name?: string | null;
  textBody?: string;
  emailSubject?: string;
  /** Show the formatted number under the buttons. */
  showNumber?: boolean;
  className?: string;
  onAction?: (kind: ContactKind) => void;
}) {
  const { locale } = useCopy();
  const copy = nativeFeelCopy(locale);
  const tel = telHref(phone);
  // Read at tap time: the boot script has set the platform by then.
  const sms = canText(phone) ? smsHref(phone, textBody ?? "", "web") : null;
  const mail = mailtoHref(email, { subject: emailSubject });
  if (!tel && !mail) return null;
  const who = (name || "").trim();
  const label = (generic: string, named: string) => (who ? fill(named, { name: who }) : generic);
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)} data-ke="contact-actions">
      {tel ? (
        <Button variant="secondary" size="md" asChild>
          <a href={tel} aria-label={label(copy.contactCall, copy.contactCallName)} data-ke="contact-call" onClick={() => onAction?.("call")}>
            <Phone className="size-4" aria-hidden />
            {copy.contactCall}
          </a>
        </Button>
      ) : null}
      {sms ? (
        <Button variant="secondary" size="md" asChild>
          <a
            href={sms}
            aria-label={label(copy.contactText, copy.contactTextName)}
            data-ke="contact-text"
            onClick={(event) => {
              // iOS Messages reads "&body=", Android "?body=".
              const platformHref = smsHref(phone, textBody ?? "", documentUiPlatform());
              if (platformHref) event.currentTarget.href = platformHref;
              onAction?.("text");
            }}
          >
            <MessageSquare className="size-4" aria-hidden />
            {copy.contactText}
          </a>
        </Button>
      ) : null}
      {mail ? (
        <Button variant="secondary" size="md" asChild>
          <a href={mail} aria-label={label(copy.contactEmail, copy.contactEmailName)} data-ke="contact-email" onClick={() => onAction?.("email")}>
            <Mail className="size-4" aria-hidden />
            {copy.contactEmail}
          </a>
        </Button>
      ) : null}
      {showNumber && tel ? (
        <span className="basis-full text-sm text-muted" dir="ltr" data-ke="contact-number">
          {formatPhone(phone, locale)}
        </span>
      ) : null}
    </div>
  );
}
