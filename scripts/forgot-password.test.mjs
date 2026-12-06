import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import { tx } from "../src/lib/copy.ts";
import { friendlyResetMailError } from "../src/lib/auth/reset-errors.ts";
import { presentAuthCopy } from "../src/lib/auth/present-auth-copy.ts";
import {
  RESET_MAIL_NOT_CONFIGURED,
  assertResetMailConfigured,
  resetMailConfigured,
} from "../src/lib/server/reset-mail-config.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(rel) {
  return readFileSync(join(root, rel), "utf8");
}

describe("forgot-password flow", () => {
  it("wires Better Auth sendResetPassword instead of enabled-only email/password", () => {
    const server = read("src/lib/auth/server.ts");
    const emailPassword = read("src/lib/auth/email-password.ts");
    assert.match(server, /emailAndPasswordConfig/);
    assert.match(server, /emailAndPassword:\s*emailAndPasswordConfig/);
    assert.doesNotMatch(server, /emailAndPassword:\s*\{\s*enabled:\s*true\s*\}/);
    assert.match(emailPassword, /sendResetPassword/);
    assert.match(emailPassword, /reset-mail/);
    assert.match(emailPassword, /resetPasswordTokenExpiresIn:\s*60 \* 60/);
  });

  it("registers /forgot-password so Production does not 404", () => {
    const routeFile = read("src/routes/forgot-password.tsx");
    const routeTree = read("src/routeTree.gen.ts");
    assert.match(routeFile, /createFileRoute\("\/forgot-password"\)/);
    assert.match(routeFile, /authClient\.requestPasswordReset/);
    assert.match(routeFile, /redirectTo:/);
    assert.match(routeFile, /"\/reset-password"/);
    assert.match(routeFile, /getResetMailReady/);
    assert.match(routeFile, /mailReady/);
    assert.match(routeFile, /forgotPasswordMailMissing/);
    for (const locale of ["en", "fr"]) {
      assert.doesNotMatch(tx(locale, "forgotPasswordMailMissing"), /RESEND_API_KEY|SENDGRID_API_KEY|TITAN_APP_PASSWORD|Vercel/);
    }
    assert.match(tx("en", "forgotPasswordMailMissing"), /Try again.*sign-in method/);
    assert.match(routeTree, /from '\.\/routes\/forgot-password'/);
    assert.match(routeTree, /id:\s*'\/forgot-password'/);
    assert.match(routeTree, /path:\s*'\/forgot-password'/);
    assert.match(routeTree, /fullPath:\s*'\/forgot-password'/);
    assert.match(routeTree, /ForgotPasswordRoute/);
  });

  it("login Forgot password is a real link to /forgot-password", () => {
    const login = read("src/routes/login.tsx");
    const copy = (read("src/lib/copy-en.ts") + read("src/lib/copy-fr.ts"));
    assert.match(login, /forgotTo/);
    assert.match(login, /\/forgot-password/);
    assert.match(login, /t\("forgotPassword"\)/);
    assert.match(login, /t\("forgotPasswordLead"\)/);
    assert.match(copy, /forgotPassword: "Forgot password\?"/);
    assert.match(copy, /forgotPassword: "Mot de passe oublié \?"/);
    assert.match(copy, /If none of the passwords you remember work/);
    assert.match(copy, /Si aucun des mots de passe dont vous vous souvenez ne fonctionne/);
    assert.doesNotMatch(login, /Forgot password\?/);
    assert.doesNotMatch(login, /setForgotOpen/);
    assert.doesNotMatch(login, /authClient\.requestPasswordReset/);
    assert.doesNotMatch(login, /authClient\.forgetPassword/);
  });

  it("reset token page posts a new password and returns to login", () => {
    const reset = read("src/routes/reset-password.tsx");
    assert.match(reset, /createFileRoute\("\/reset-password"\)/);
    assert.match(reset, /authClient\.resetPassword/);
    assert.match(reset, /<Shell>/);
    const fallback = read("src/lib/back-parent.ts");
    assert.match(fallback, /reset-password[\s\S]*?target\(search.from === "gov" \? "\/gov\/login" : "\/login", "signIn"\)/);
    assert.match((read("src/lib/copy-en.ts") + read("src/lib/copy-fr.ts")), /backToSignIn: "Back to sign in"/);
    assert.match((read("src/lib/copy-en.ts") + read("src/lib/copy-fr.ts")), /backToSignIn: "Retour à la connexion"/);
  });

  it("shows a password visibility toggle on login and reset forms", () => {
    const field = read("src/components/password-field.tsx");
    const login = read("src/routes/login.tsx");
    const reset = read("src/routes/reset-password.tsx");
    const copy = (read("src/lib/copy-en.ts") + read("src/lib/copy-fr.ts"));
    assert.match(field, /t\("showPassword"\)/);
    assert.match(field, /t\("hidePassword"\)/);
    assert.match(field, /EyeOff/);
    assert.match(copy, /showPassword: "Show password"/);
    assert.match(copy, /hidePassword: "Hide password"/);
    assert.match(copy, /showPassword: "Afficher le mot de passe"/);
    assert.match(login, /PasswordField/);
    assert.match(reset, /PasswordField/);
    assert.match(reset, /t\("resetPasswordNew"\)/);
    assert.match(reset, /t\("resetPasswordConfirm"\)/);
    assert.match(copy, /resetPasswordNew: "New password"/);
    assert.match(copy, /resetPasswordConfirm: "Confirm password"/);
  });

  it("refuses to pretend a reset email was sent when Resend/SendGrid are missing", () => {
    const mail = read("src/lib/server/reset-mail.ts");
    const config = read("src/lib/server/reset-mail-config.ts");
    const authApi = read("src/routes/api/auth/$.ts");
    assert.match(mail, /assertResetMailConfigured/);
    assert.match(mail, /getResetMailReady/);
    assert.match(mail, /sendTransactionalMail/);
    assert.match(config, /RESET_MAIL_NOT_CONFIGURED/);
    assert.match(config, /RESEND_API_KEY/);
    assert.match(config, /SENDGRID_API_KEY/);
    assert.match(config, /TITAN_APP_PASSWORD/);
    assert.doesNotMatch(mail, /kidease-reset/);
    assert.match(authApi, /assertResetMailConfigured/);
    assert.match(authApi, /\/request-password-reset/);
    assert.match(authApi, /status: 503/);
  });

  it("maps missing mail config to honest UI copy", () => {
    const unavailable = friendlyResetMailError("Email is not configured (missing RESEND_API_KEY or SENDGRID_API_KEY)");
    assert.equal(unavailable, "Could not send a reset email.");
    assert.doesNotMatch(unavailable, /RESEND_API_KEY|SENDGRID_API_KEY|TITAN_APP_PASSWORD|configured/);
    assert.equal(presentAuthCopy("fr", unavailable), tx("fr", "forgotPasswordSendFailed"));
    assert.match(friendlyResetMailError("Email could not be sent (401)."), /could not be sent/);
    assert.equal(friendlyResetMailError("Please complete the security check."), "Please complete the security check.");
  });

  it("treats blank Resend/SendGrid keys as not configured", () => {
    assert.equal(resetMailConfigured({}), false);
    assert.equal(resetMailConfigured({ RESEND_API_KEY: "  " }), false);
    assert.equal(resetMailConfigured({ RESEND_API_KEY: "re_test" }), true);
    assert.equal(resetMailConfigured({ SENDGRID_API_KEY: "sg_test" }), true);
    assert.equal(resetMailConfigured({ TITAN_APP_PASSWORD: "not-a-real-password" }), true);
    assert.throws(() => assertResetMailConfigured({}), { message: RESET_MAIL_NOT_CONFIGURED });
  });
});
