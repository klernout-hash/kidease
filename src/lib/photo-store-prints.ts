import { createHash, timingSafeEqual } from "node:crypto";

export function holdPhotoPrintOrder(_order: { orderId: string }) {
  return { sent: false, reason: "held" } as const;
}

const SHIPPING_STATUSES = ["pending", "printing", "shipped", "delivered", "cancelled"] as const;
type ShippingStatus = (typeof SHIPPING_STATUSES)[number];

function isShippingStatus(value: unknown): value is ShippingStatus {
  return SHIPPING_STATUSES.some((status) => status === value);
}

export function photoPrintCallback(
  order: { callbackTokenHash: string } | null, token: string | null | undefined, shippingStatus: unknown,
) {
  if (!order) return { status: 404 } as const;
  if (!token || !/^[a-f0-9]{64}$/i.test(order.callbackTokenHash)) return { status: 401 } as const;
  const digest = createHash("sha256").update(token).digest();
  const expected = Buffer.from(order.callbackTokenHash, "hex");
  if (!timingSafeEqual(digest, expected)) return { status: 401 } as const;
  if (!isShippingStatus(shippingStatus)) return { status: 400 } as const;
  return { status: 200, update: { shippingStatus } } as const;
}
