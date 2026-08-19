import {
  NBA_ACTION_TYPES,
  NBA_TIMINGS,
  type NbaAnalysisInput,
  type NbaDecision,
} from "./contracts";

export interface ValidationSuccess<T> {
  success: true;
  data: T;
  issues: [];
}

export interface ValidationFailure {
  success: false;
  issues: string[];
}

export type ValidationResult<T> = ValidationSuccess<T> | ValidationFailure;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isNonEmptyString);
}

function hasDuplicates(values: readonly string[]): boolean {
  return new Set(values).size !== values.length;
}

/** Validates the untrusted JSON returned by the model. */
export function validateNbaDecision(value: unknown): ValidationResult<NbaDecision> {
  if (!isRecord(value)) {
    return { success: false, issues: ["The response must be a JSON object."] };
  }

  const issues: string[] = [];
  const expectedKeys = new Set([
    "customerId",
    "actionType",
    "targetOrderId",
    "productIds",
    "evidenceEventIds",
    "timing",
    "rationale",
    "messageBrief",
  ]);

  for (const key of Object.keys(value)) {
    if (!expectedKeys.has(key)) {
      issues.push(`Unexpected field: ${key}.`);
    }
  }

  if (!isNonEmptyString(value.customerId)) {
    issues.push("customerId must be a non-empty string.");
  }
  if (
    typeof value.actionType !== "string" ||
    !NBA_ACTION_TYPES.includes(value.actionType as (typeof NBA_ACTION_TYPES)[number])
  ) {
    issues.push(`actionType must be one of: ${NBA_ACTION_TYPES.join(", ")}.`);
  }
  if (value.targetOrderId !== null && !isNonEmptyString(value.targetOrderId)) {
    issues.push("targetOrderId must be a non-empty string or null.");
  }
  if (!isStringArray(value.productIds)) {
    issues.push("productIds must be an array of non-empty strings.");
  }
  if (!isStringArray(value.evidenceEventIds)) {
    issues.push("evidenceEventIds must be an array of non-empty strings.");
  }
  if (
    typeof value.timing !== "string" ||
    !NBA_TIMINGS.includes(value.timing as (typeof NBA_TIMINGS)[number])
  ) {
    issues.push(`timing must be one of: ${NBA_TIMINGS.join(", ")}.`);
  }
  if (!isNonEmptyString(value.rationale)) {
    issues.push("rationale must be a non-empty string.");
  }
  if (!isNonEmptyString(value.messageBrief)) {
    issues.push("messageBrief must be a non-empty string.");
  }

  if (issues.length > 0) {
    return { success: false, issues };
  }

  return {
    success: true,
    issues: [],
    data: value as unknown as NbaDecision,
  };
}

/**
 * Checks all identifiers and action invariants against canonical application
 * data. Passing Structured Outputs is not enough: model-provided references are
 * still untrusted until this function succeeds.
 */
export function validateDecisionReferences(
  decision: NbaDecision,
  input: NbaAnalysisInput,
): string[] {
  const issues: string[] = [];
  const orderById = new Map(input.orders.map((order) => [order.id, order]));
  const eventIds = new Set(input.events.map((event) => event.id));
  const menuItemIds = new Set(input.menuItems.map((item) => item.id));

  if (decision.customerId !== input.customer.id) {
    issues.push(
      `customerId ${JSON.stringify(decision.customerId)} does not match the analyzed customer.`,
    );
  }

  if (decision.targetOrderId !== null && !orderById.has(decision.targetOrderId)) {
    issues.push(`Unknown targetOrderId: ${decision.targetOrderId}.`);
  }

  for (const productId of decision.productIds) {
    if (!menuItemIds.has(productId)) {
      issues.push(`Unknown productId: ${productId}.`);
    }
  }

  for (const eventId of decision.evidenceEventIds) {
    if (!eventIds.has(eventId)) {
      issues.push(`Unknown evidenceEventId: ${eventId}.`);
    }
  }

  if (hasDuplicates(decision.productIds)) {
    issues.push("productIds cannot contain duplicates.");
  }
  if (hasDuplicates(decision.evidenceEventIds)) {
    issues.push("evidenceEventIds cannot contain duplicates.");
  }
  if (decision.productIds.length > 4) {
    issues.push("At most four products may be selected.");
  }
  if (decision.evidenceEventIds.length > 8) {
    issues.push("At most eight evidence events may be cited.");
  }

  if (decision.actionType === "REPEAT_ORDER") {
    if (decision.targetOrderId === null) {
      issues.push("REPEAT_ORDER requires targetOrderId.");
    }
    if (decision.productIds.length === 0) {
      issues.push("REPEAT_ORDER requires at least one productId.");
    }

    const targetOrder =
      decision.targetOrderId === null
        ? undefined
        : orderById.get(decision.targetOrderId);
    if (targetOrder) {
      const originalProductIds = new Set(
        targetOrder.items.map((item) => item.menuItemId),
      );
      for (const productId of decision.productIds) {
        if (!originalProductIds.has(productId)) {
          issues.push(
            `Product ${productId} is not part of target order ${targetOrder.id}.`,
          );
        }
      }
      for (const originalProductId of originalProductIds) {
        if (!decision.productIds.includes(originalProductId)) {
          issues.push(
            `REPEAT_ORDER omitted product ${originalProductId} from target order ${targetOrder.id}.`,
          );
        }
      }
    }
  }

  if (
    decision.actionType === "RECOMMEND_ITEM" &&
    decision.productIds.length === 0
  ) {
    issues.push("RECOMMEND_ITEM requires at least one productId.");
  }

  if (decision.actionType === "NO_ACTION") {
    if (decision.targetOrderId !== null) {
      issues.push("NO_ACTION must not reference a target order.");
    }
    if (decision.productIds.length > 0) {
      issues.push("NO_ACTION must not select products.");
    }
    if (decision.timing !== "LATER") {
      issues.push("NO_ACTION must use timing LATER.");
    }
  }

  return issues;
}

export function validateNbaAnalysisInput(input: NbaAnalysisInput): string[] {
  const issues: string[] = [];

  if (!isNonEmptyString(input.customer.id)) {
    issues.push("customer.id must be a non-empty string.");
  }
  if (!isNonEmptyString(input.customer.displayName)) {
    issues.push("customer.displayName must be a non-empty string.");
  }
  if (!Number.isFinite(input.engagement.score)) {
    issues.push("engagement.score must be finite.");
  }
  if (Number.isNaN(Date.parse(input.now))) {
    issues.push("now must be an ISO-8601-compatible date string.");
  }

  const menuIds = input.menuItems.map((item) => item.id);
  const orderIds = input.orders.map((order) => order.id);
  const eventIds = input.events.map((event) => event.id);
  if (hasDuplicates(menuIds)) issues.push("menuItems contain duplicate ids.");
  if (hasDuplicates(orderIds)) issues.push("orders contain duplicate ids.");
  if (hasDuplicates(eventIds)) issues.push("events contain duplicate ids.");

  for (const item of input.menuItems) {
    if (!isNonEmptyString(item.id) || !isNonEmptyString(item.name)) {
      issues.push("Every menu item needs a non-empty id and name.");
    }
    if (!Number.isInteger(item.priceCents) || item.priceCents < 0) {
      issues.push(`Menu item ${item.id} has an invalid priceCents.`);
    }
    if (!/^[A-Z]{3}$/.test(item.currency)) {
      issues.push(`Menu item ${item.id} must use a three-letter currency code.`);
    }
  }

  for (const order of input.orders) {
    if (!isNonEmptyString(order.id) || Number.isNaN(Date.parse(order.occurredAt))) {
      issues.push("Every order needs a non-empty id and valid occurredAt.");
    }
    for (const item of order.items) {
      if (!isNonEmptyString(item.menuItemId)) {
        issues.push(`Order ${order.id} contains an empty menuItemId.`);
      }
      if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
        issues.push(`Order ${order.id} contains an invalid quantity.`);
      }
      if (
        item.unitPriceCents !== undefined &&
        (!Number.isInteger(item.unitPriceCents) || item.unitPriceCents < 0)
      ) {
        issues.push(`Order ${order.id} contains an invalid historical price.`);
      }
    }
  }

  for (const event of input.events) {
    if (
      !isNonEmptyString(event.id) ||
      !isNonEmptyString(event.type) ||
      !isNonEmptyString(event.summary) ||
      Number.isNaN(Date.parse(event.occurredAt))
    ) {
      issues.push("Every event needs id, type, summary, and a valid occurredAt.");
    }
  }

  return issues;
}
