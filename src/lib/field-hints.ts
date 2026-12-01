/**
 * Keyboard and autofill hints for a form field, so the phone shows the
 * right keyboard (number pad, @ key) and offers the saved contact card or
 * the code from Messages. scripts/native-feel.test.mjs scans every form
 * field in src/ against these rules.
 */

export type FieldKind =
  | "tel"
  | "work-tel"
  | "email"
  | "work-email"
  | "postal"
  | "street"
  | "city"
  | "otp"
  | "name";

export type FieldHints = {
  type?: "tel" | "email" | "text";
  inputMode?: "tel" | "email" | "numeric" | "text";
  autoComplete: string;
  autoCapitalize?: "off" | "words" | "characters" | "sentences";
  autoCorrect?: "off" | "on";
  spellCheck?: boolean;
};

export function fieldHints(kind: FieldKind): FieldHints {
  switch (kind) {
    case "tel":
      return { type: "tel", inputMode: "tel", autoComplete: "tel" };
    case "work-tel":
      return { type: "tel", inputMode: "tel", autoComplete: "work tel" };
    case "email":
      return { type: "email", inputMode: "email", autoComplete: "email", autoCapitalize: "off", autoCorrect: "off", spellCheck: false };
    case "work-email":
      return { type: "email", inputMode: "email", autoComplete: "work email", autoCapitalize: "off", autoCorrect: "off", spellCheck: false };
    case "postal":
      // Canadian postal codes have letters (R3C 4T3): text keyboard, capitals.
      return { type: "text", inputMode: "text", autoComplete: "postal-code", autoCapitalize: "characters", autoCorrect: "off", spellCheck: false };
    case "street":
      return { type: "text", autoComplete: "street-address", autoCapitalize: "words" };
    case "city":
      return { type: "text", autoComplete: "address-level2", autoCapitalize: "words" };
    case "otp":
      return { type: "text", inputMode: "numeric", autoComplete: "one-time-code", autoCorrect: "off", spellCheck: false };
    case "name":
      return { type: "text", autoComplete: "name", autoCapitalize: "words", autoCorrect: "off", spellCheck: false };
  }
}
