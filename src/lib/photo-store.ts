import { taxCentsFromPerMillion } from "./connect-payments.ts";
import { allows, type StaffGrants } from "./staff-permissions.ts";

type StoreGuards = {
  featurePhotoStore: boolean;
  subscriptionsEnabled: boolean;
  showPayCtas: boolean;
  nativeShell: boolean;
};

export function photoStoreVisible(guards: StoreGuards): boolean {
  return guards.featurePhotoStore && guards.subscriptionsEnabled && guards.showPayCtas && !guards.nativeShell;
}

type ChildTag = { bookingId: string; childId: string };
type SalesConsent = ChildTag & { grantedBy: string; grantedAt: string; revokedAt: string | null };
type StoreItem = {
  id: string;
  centreId: string;
  status: "pending" | "approved" | "withdrawn";
  tags: readonly ChildTag[];
};
type BuyerBooking = ChildTag & { centreId: string; parentId: string; status: string };

function sameChild(left: ChildTag, right: ChildTag): boolean {
  return left.bookingId === right.bookingId && left.childId === right.childId;
}

export function grantPhotoSalesConsent(
  consents: readonly SalesConsent[], grant: Omit<SalesConsent, "revokedAt">,
): readonly SalesConsent[] {
  if (consents.some((consent) => sameChild(consent, grant) && consent.revokedAt === null)) return consents;
  return [...consents, { ...grant, revokedAt: null }];
}

export function revokePhotoSalesConsent(
  consents: readonly SalesConsent[], tag: ChildTag, revokedAt: string,
): SalesConsent[] {
  return consents.map((consent) =>
    sameChild(consent, tag) && consent.revokedAt === null ? { ...consent, revokedAt } : consent,
  );
}

export function photoItemEligible(
  item: StoreItem, parentId: string, bookings: readonly BuyerBooking[], consents: readonly SalesConsent[],
): boolean {
  return item.status === "approved" &&
    item.tags.every((tag) => consents.some((consent) => sameChild(consent, tag) && consent.revokedAt === null)) &&
    bookings.some((booking) => booking.parentId === parentId && booking.centreId === item.centreId &&
      (booking.status === "accepted" || booking.status === "active") &&
      item.tags.some((tag) => sameChild(tag, booking)));
}

type PhotoRole = "guest" | "unenrolled" | "enrolled" | "government" | "staff" | "manager" | "owner" | "admin";

export function photoStoreStaffAccess(role: PhotoRole, grants?: StaffGrants) {
  const canSeeMoney = role === "owner" || (role === "manager" && !!grants && allows(grants, "bills", "edit"));
  return {
    canUpload: role === "staff" || role === "manager" || role === "owner",
    canApprove: role === "owner" || (role === "manager" && !!grants && allows(grants, "children", "edit")),
    canSeePrices: canSeeMoney,
    canSeeOrders: canSeeMoney,
    canSeeRevenue: canSeeMoney,
  };
}

export function photoStorePresentation(guards: StoreGuards, locale: "en" | "fr") {
  if (!photoStoreVisible(guards)) return null;
  return { checkoutLabel: locale === "fr" ? "Passer à la caisse" : "Checkout" };
}

type OrderLine = {
  id: string;
  orderId: string;
  itemId: string;
  product: "digital" | "print";
  status: "pending" | "paid" | "shipped" | "cancelled" | "refunded";
};

export function planPhotoRevocation(
  tag: ChildTag, items: readonly StoreItem[], lines: readonly OrderLine[],
) {
  const withdrawnItemIds = items.filter((item) => item.tags.some((child) => sameChild(child, tag)))
    .map((item) => item.id);
  const affected = lines.filter((line) => withdrawnItemIds.includes(line.itemId));
  return {
    withdrawnItemIds,
    adminActions: affected.filter((line) => line.product === "print" &&
      (line.status === "pending" || line.status === "paid"))
      .map((line) => ({ orderId: line.orderId, lineId: line.id, action: "cancel + refund", executed: false } as const)),
    retainedDownloadLineIds: affected.filter((line) => line.product === "digital" && line.status === "paid")
      .map((line) => line.id),
  };
}

type Province = "AB" | "BC" | "MB" | "NB" | "NL" | "NS" | "NT" | "NU" | "ON" | "PE" | "QC" | "SK" | "YT";
type PhotoTaxConfig = {
  status: "placeholder - Kyle to confirm";
  rates: Partial<Record<Province, readonly { labelEn: string; labelFr: string; perMillion: number }[]>>;
};

export function buildPhotoCheckoutRequest(
  orderId: string, subtotalCents: number, province: Province, taxConfig: PhotoTaxConfig,
) {
  const rates = taxConfig.rates[province];
  if (!orderId || !Number.isSafeInteger(subtotalCents) || subtotalCents < 0 || !rates) return null;
  const taxLines = [];
  for (const { labelEn, labelFr, perMillion } of rates) {
    const amountCents = taxCentsFromPerMillion(subtotalCents, perMillion);
    if (amountCents === null || !Number.isSafeInteger(amountCents)) return null;
    taxLines.push({ labelEn, labelFr, amountCents });
  }
  const taxCents = taxLines.reduce((total, line) => total + line.amountCents, 0);
  const totalCents = subtotalCents + taxCents;
  if (!Number.isSafeInteger(totalCents)) return null;
  return { currency: "cad" as const, metadata: { orderId }, subtotalCents, taxLines, taxCents, totalCents };
}

export function createPhotoCheckout(input: {
  role: PhotoRole;
  guards: StoreGuards;
  parentId: string;
  centreId: string;
  bookings: readonly BuyerBooking[];
  consents: readonly SalesConsent[];
  lines: readonly { item: StoreItem; product: OrderLine["product"]; quantity: number; unitCents: number }[];
  featurePhotoPrints: boolean;
  orderId: string;
  province: Province;
  taxConfig: PhotoTaxConfig;
}) {
  if (input.role === "guest" || input.role === "unenrolled" || input.role === "government") {
    return { status: 404 } as const;
  }
  if (input.role !== "enrolled" || !photoStoreVisible(input.guards)) return { status: 403 } as const;
  if (!input.lines.length || input.lines.some(({ item, product }) =>
    item.centreId !== input.centreId || (product === "print" && !input.featurePhotoPrints) ||
    !photoItemEligible(item, input.parentId, input.bookings, input.consents),
  )) return { status: 403 } as const;

  // Prices and item records are expected to come from the centre's trusted catalog.
  if (input.lines.some(({ quantity, unitCents }) =>
    !Number.isSafeInteger(quantity) || quantity < 1 || !Number.isSafeInteger(unitCents) || unitCents < 0,
  )) return { status: 400 } as const;
  const subtotalCents = input.lines.reduce((total, line) => total + line.quantity * line.unitCents, 0);
  const request = buildPhotoCheckoutRequest(input.orderId, subtotalCents, input.province, input.taxConfig);
  return request ? { status: 200, request } as const : { status: 400 } as const;
}

/** Caller holds the returned claim set and discards it if the order write fails. */
export function claimPhotoOrderEvent(
  claimedIds: ReadonlySet<string>, eventId: string | null | undefined,
) {
  const key = eventId?.trim();
  if (!key) return { claimed: true, claimedIds };
  if (claimedIds.has(key)) return { claimed: false, claimedIds };
  return { claimed: true, claimedIds: new Set([...claimedIds, key]) };
}

export function photoRevenueEntry(
  orderId: string, grossCents: number, config: { platformFeeBps: number; connectReady: boolean },
) {
  const { platformFeeBps, connectReady } = config;
  if (!Number.isSafeInteger(grossCents) || grossCents < 0 ||
    !Number.isInteger(platformFeeBps) || platformFeeBps < 0 || platformFeeBps > 10_000) return null;
  const platformFeeCents = Number((BigInt(grossCents) * BigInt(platformFeeBps) + 5_000n) / 10_000n);
  return {
    orderId,
    grossCents,
    platformFeeCents,
    centreShareCents: grossCents - platformFeeCents,
    status: "accrued",
    note: connectReady ? null : { en: "Connect payouts to receive", fr: "Connectez les versements pour recevoir" },
  } as const;
}
