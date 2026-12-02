import { createFileRoute } from "@tanstack/react-router";
import { dialActionTwiml } from "@/lib/voice";
import { logSecurityEvent, requestIp } from "@/lib/server/security-events";
import { authorizeTwilioPost } from "@/lib/server/sms-status";

/**
 * <Dial action> for in-app calls. Twilio posts here (signed) when the dial
 * ends, with DialCallStatus and DialCallDuration. Settles the daily media
 * cap to real minutes, writes the call note into the thread, then hangs up.
 * Never dials anything.
 */
async function run(request: Request) {
  const ip = requestIp(request);
  const auth = await authorizeTwilioPost(request, process.env.TWILIO_VOICE_STATUS_URL);
  const xml = { status: 200, headers: { "Content-Type": "text/xml" } };
  if (!auth.ok) {
    await logSecurityEvent({ kind: "webhook_reject", detail: "twilio voice status", ip });
    return auth.response;
  }
  const dialStatus = auth.params.DialCallStatus || "";
  const callSid = (auth.params.CallSid || "").trim();
  if (callSid) {
    const { settleVoiceCall } = await import("@/lib/server/media-usage");
    await settleVoiceCall({ callSid, dialStatus, dialDurationSeconds: auth.params.DialCallDuration });
    // The call goes into the thread: "Voice call, N min", or "Missed voice call" with an
    // unread mark for the side that did not answer. Never fails the webhook.
    try {
      const { getSql } = await import("@/lib/db");
      const { postVoiceCallNote } = await import("@/lib/server/call-notes.server");
      await postVoiceCallNote(await getSql(), { callSid, dialStatus, durationSeconds: auth.params.DialCallDuration });
    } catch {
      /* logged inside postVoiceCallNote */
    }
  }
  await logSecurityEvent({ kind: "webhook_accept", detail: "twilio voice status", ip });
  return new Response(dialActionTwiml(dialStatus), xml);
}

export const Route = createFileRoute("/api/voice/status")({
  server: {
    handlers: {
      GET: () => new Response("Method Not Allowed", { status: 405 }),
      POST: ({ request }) => run(request),
    },
  },
});
