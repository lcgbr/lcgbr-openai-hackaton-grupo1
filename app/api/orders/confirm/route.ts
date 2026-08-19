import {
  DEMO_CUSTOMERS,
  DEMO_MENU_ITEMS,
  DEMO_ORDERS,
} from "@/lib/data/seed";

const ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;

type ConfirmPayload = {
  recommendationId: string;
  customerId: string;
  productIds: string[];
};

export async function POST(request: Request) {
  const payload = await readPayload(request);
  if (!payload) {
    return Response.json({ ok: false, error: "invalid_confirmation" }, { status: 400 });
  }

  try {
    const { confirmRecommendationOrder, ensureDemoSeeded } = await import(
      "@/lib/data/d1-repository"
    );
    await ensureDemoSeeded();
    const order = await confirmRecommendationOrder({
      recommendationId: payload.recommendationId,
      channel: "TELEGRAM",
    });
    return Response.json({
      ok: true,
      persisted: true,
      simulated: false,
      order: presentOrder(order),
    });
  } catch (error) {
    // The local showcase remains executable before D1 migrations are applied.
    // The fallback still derives every item and price from the canonical seed.
    console.warn("Order confirmation using canonical demo fallback", error);
    const fallback = createCanonicalFallback(payload);
    if (!fallback) {
      return Response.json(
        { ok: false, error: "recommendation_not_confirmable" },
        { status: 404 },
      );
    }
    return Response.json({
      ok: true,
      persisted: false,
      simulated: true,
      order: fallback,
    });
  }
}

async function readPayload(request: Request): Promise<ConfirmPayload | undefined> {
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    return undefined;
  }
  if (!isRecord(value)) return undefined;
  if (
    typeof value.recommendationId !== "string" ||
    !ID_PATTERN.test(value.recommendationId) ||
    typeof value.customerId !== "string" ||
    !ID_PATTERN.test(value.customerId) ||
    !Array.isArray(value.productIds) ||
    value.productIds.length === 0 ||
    value.productIds.length > 4 ||
    value.productIds.some(
      (item) => typeof item !== "string" || !ID_PATTERN.test(item),
    ) ||
    new Set(value.productIds).size !== value.productIds.length
  ) {
    return undefined;
  }
  return {
    recommendationId: value.recommendationId,
    customerId: value.customerId,
    productIds: value.productIds as string[],
  };
}

function createCanonicalFallback(payload: ConfirmPayload) {
  if (!DEMO_CUSTOMERS.some((customer) => customer.id === payload.customerId)) {
    return undefined;
  }
  const menuIds = new Set(DEMO_MENU_ITEMS.map((item) => item.id));
  if (payload.productIds.some((id) => !menuIds.has(id))) return undefined;

  const requested = new Set(payload.productIds);
  const matchingOrder = DEMO_ORDERS
    .filter((order) => order.customerId === payload.customerId)
    .sort((left, right) => Date.parse(right.placedAt) - Date.parse(left.placedAt))
    .find((order) => {
      const orderIds = new Set(order.items.map((item) => item.menuItemId));
      return (
        orderIds.size === requested.size &&
        [...requested].every((id) => orderIds.has(id))
      );
    });

  const items = matchingOrder
    ? matchingOrder.items
    : payload.productIds.map((id, index) => {
        const item = DEMO_MENU_ITEMS.find((candidate) => candidate.id === id)!;
        return {
          id: `simulated-${index + 1}`,
          orderId: "simulated",
          menuItemId: item.id,
          nameSnapshot: item.name,
          quantity: 1,
          unitPriceCents: item.priceCents,
          customizations: {},
        };
      });
  const totalCents = matchingOrder?.totalCents ?? items.reduce(
    (total, item) => total + item.quantity * item.unitPriceCents,
    0,
  );

  return {
    id: `order-simulated-${crypto.randomUUID()}`,
    customerId: payload.customerId,
    status: "CONFIRMED",
    totalCents,
    addressLabel: matchingOrder?.addressLabel ?? null,
    items: items.map((item) => ({
      menuItemId: item.menuItemId,
      name: item.nameSnapshot,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
      customizations: item.customizations,
    })),
  };
}

function presentOrder(order: {
  id: string;
  customerId: string;
  status: string;
  totalCents: number;
  addressLabel: string | null;
  items: Array<{
    menuItemId: string;
    nameSnapshot: string;
    quantity: number;
    unitPriceCents: number;
    customizations: unknown;
  }>;
}) {
  return {
    id: order.id,
    customerId: order.customerId,
    status: order.status,
    totalCents: order.totalCents,
    addressLabel: order.addressLabel,
    items: order.items.map((item) => ({
      menuItemId: item.menuItemId,
      name: item.nameSnapshot,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
      customizations: item.customizations,
    })),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
