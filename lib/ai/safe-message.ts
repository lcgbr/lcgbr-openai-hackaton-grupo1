import type {
  CanonicalMenuItem,
  NbaAnalysisInput,
  NbaDecision,
  SafeCustomerMessage,
  SafeMessageLineItem,
} from "./contracts";
import { validateDecisionReferences } from "./validation";

export class UnsafeMessageDecisionError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(`Cannot compose a safe customer message: ${issues.join(" ")}`);
    this.name = "UnsafeMessageDecisionError";
    this.issues = issues;
  }
}

function formatMoney(cents: number, currency: string, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
  }).format(cents / 100);
}

function listNames(items: SafeMessageLineItem[], locale: string): string {
  const names = items.map((item) =>
    item.quantity === 1 ? item.name : `${item.quantity}× ${item.name}`,
  );
  return new Intl.ListFormat(locale, {
    style: "long",
    type: "conjunction",
  }).format(names);
}

function assertSingleCurrency(items: CanonicalMenuItem[]): string | null {
  if (items.length === 0) return null;
  const currencies = new Set(items.map((item) => item.currency));
  if (currencies.size > 1) {
    throw new UnsafeMessageDecisionError([
      "Selected menu items use different currencies.",
    ]);
  }
  return items[0].currency;
}

function repeatItemName(name: string, modifications: readonly string[] = []) {
  const isHalf = modifications.some((item) => /^portion:\s*HALF$/i.test(item));
  const removal = modifications
    .map((item) => item.match(/^remove:\s*(.+)$/i)?.[1])
    .find(Boolean);
  return `${isHalf ? "½ " : ""}${name}${removal ? ` sem ${removal}` : ""}`;
}

/**
 * Produces final copy without interpolating model prose. Names and prices always
 * come from the canonical menu, and repeat quantities come from the cited order.
 * NO_ACTION intentionally returns null so it cannot accidentally be activated.
 */
export function composeSafeCustomerMessage(
  decision: NbaDecision,
  input: NbaAnalysisInput,
): SafeCustomerMessage | null {
  const issues = validateDecisionReferences(decision, input);
  if (issues.length > 0) throw new UnsafeMessageDecisionError(issues);
  if (decision.actionType === "NO_ACTION") return null;

  const locale = input.locale ?? "pt-BR";
  const menuById = new Map(input.menuItems.map((item) => [item.id, item]));
  const selectedMenuItems = decision.productIds.map((id) => {
    const item = menuById.get(id);
    // References were checked above; this guard also protects future refactors.
    if (!item) {
      throw new UnsafeMessageDecisionError([`Unknown productId: ${id}.`]);
    }
    return item;
  });
  const currency = assertSingleCurrency(selectedMenuItems);

  const repeatedItems = new Map<
    string,
    { quantity: number; unitPriceCents?: number; modifications?: string[] }
  >();
  let repeatedOrderTotal: number | undefined;
  if (decision.actionType === "REPEAT_ORDER" && decision.targetOrderId) {
    const order = input.orders.find(
      (candidate) => candidate.id === decision.targetOrderId,
    );
    repeatedOrderTotal = order?.totalCents;
    for (const item of order?.items ?? []) {
      const current = repeatedItems.get(item.menuItemId);
      repeatedItems.set(item.menuItemId, {
        quantity: (current?.quantity ?? 0) + item.quantity,
        unitPriceCents: item.unitPriceCents ?? current?.unitPriceCents,
        modifications: item.modifications ?? current?.modifications,
      });
    }
  }

  const lineItems: SafeMessageLineItem[] = selectedMenuItems.map((item) => {
    const repeated = repeatedItems.get(item.id);
    const quantity = repeated?.quantity ?? 1;
    const unitPriceCents = repeated?.unitPriceCents ?? item.priceCents;
    return {
      id: item.id,
      name:
        decision.actionType === "REPEAT_ORDER"
          ? repeatItemName(item.name, repeated?.modifications)
          : item.name,
      quantity,
      unitPriceCents,
      subtotalCents: unitPriceCents * quantity,
      currency: item.currency,
    };
  });
  const calculatedTotal = lineItems.reduce(
    (total, item) => total + item.subtotalCents,
    0,
  );
  const totalCents = lineItems.length
    ? decision.actionType === "REPEAT_ORDER" &&
      Number.isInteger(repeatedOrderTotal) &&
      (repeatedOrderTotal ?? -1) >= 0
      ? repeatedOrderTotal!
      : calculatedTotal
    : null;
  const greeting = `Oi, ${input.customer.displayName}!`;

  let text: string;
  if (decision.actionType === "REPEAT_ORDER") {
    const total = formatMoney(totalCents ?? 0, currency ?? "BRL", locale);
    text = `${greeting} Quer repetir ${listNames(lineItems, locale)} por ${total}?`;
  } else if (decision.actionType === "RECOMMEND_ITEM") {
    const offers = lineItems.map(
      (item) =>
        `${item.name} por ${formatMoney(item.unitPriceCents, item.currency, locale)}`,
    );
    text = `${greeting} Que tal ${new Intl.ListFormat(locale, {
      style: "long",
      type: "conjunction",
    }).format(offers)}?`;
  } else if (lineItems.length > 0) {
    const offers = lineItems.map(
      (item) =>
        `${item.name} por ${formatMoney(item.unitPriceCents, item.currency, locale)}`,
    );
    text = `${greeting} Sentimos sua falta. Se quiser pedir hoje, temos ${new Intl.ListFormat(
      locale,
      { style: "long", type: "conjunction" },
    ).format(offers)}.`;
  } else {
    text = `${greeting} Sentimos sua falta. Quando quiser uma pizza, estamos por aqui.`;
  }

  return { text, lineItems, totalCents, currency };
}
