import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const SLEEP_SENSOR_COPY = {
  en: "Sensors are extra. A staff member still checks in person.",
  fr: "Les capteurs sont un ajout. Un membre du personnel vérifie quand même en personne.",
};

const identifier = z.string().trim().min(1).max(200);
const sensorPayloadSchema = z.object({
  device_id: identifier,
  observed_at: z.iso.datetime({ offset: true }),
  kind: z.enum(["motion", "breathing_alert", "room_temp", "humidity"]),
  value: z.union([z.number(), z.boolean(), z.string().trim().min(1).max(200)]),
  unit: z.string().trim().max(40),
  event_id: identifier,
}).strict();

export type SleepSensorEvent = z.infer<typeof sensorPayloadSchema> & { source: "sensor" };

export function validateSleepSensorPayload(input: unknown): SleepSensorEvent | null {
  const parsed = sensorPayloadSchema.safeParse(input);
  return parsed.success ? { ...parsed.data, source: "sensor" } : null;
}

type WebhookResult =
  | { ok: true; event: SleepSensorEvent }
  | { ok: false; status: 400 | 401 | 404 | 409 };

/** Header format: t=<Unix seconds>,v1=<hex HMAC>. The caller must claim IDs atomically. */
export async function gateSleepSensorWebhook(input: {
  enabled: boolean;
  rawBody: string;
  signature: string;
  secret: string;
  serverNowMs: number;
  claimEventId: (eventId: string) => boolean | Promise<boolean>;
}): Promise<WebhookResult> {
  if (!input.enabled) return { ok: false, status: 404 };
  const header = /^t=(\d{1,12}),\s*v1=([a-fA-F0-9]{64})$/.exec(input.signature.trim());
  if (!input.secret.trim() || !header || Math.abs(Math.floor(input.serverNowMs / 1_000) - Number(header[1])) > 300) {
    return { ok: false, status: 401 };
  }
  const expected = createHmac("sha256", input.secret).update(`${header[1]}.${input.rawBody}`).digest();
  if (!timingSafeEqual(Buffer.from(header[2], "hex"), expected)) return { ok: false, status: 401 };

  let payload: unknown;
  try {
    payload = JSON.parse(input.rawBody);
  } catch {
    return { ok: false, status: 400 };
  }
  const event = validateSleepSensorPayload(payload);
  if (!event) return { ok: false, status: 400 };
  return await input.claimEventId(event.event_id) ? { ok: true, event } : { ok: false, status: 409 };
}
