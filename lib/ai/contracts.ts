export const NBA_ACTION_TYPES = [
  "REPEAT_ORDER",
  "RECOMMEND_ITEM",
  "REENGAGE",
  "NO_ACTION",
] as const;

export type NbaActionType = (typeof NBA_ACTION_TYPES)[number];

export const NBA_TIMINGS = ["NOW", "NEXT_EXPECTED_WINDOW", "LATER"] as const;

export type NbaTiming = (typeof NBA_TIMINGS)[number];

export type ProfileFactValue = string | number | boolean | null;

export interface NbaCustomer {
  id: string;
  displayName: string;
}

export interface NbaProfileFact {
  key: string;
  value: ProfileFactValue;
  sourceEventId?: string;
  confidence?: number;
}

export interface NbaOrderItem {
  menuItemId: string;
  quantity: number;
  /** Canonical unit price captured on the historical order. */
  unitPriceCents?: number;
  modifications?: string[];
}

export interface NbaOrder {
  id: string;
  occurredAt: string;
  status?: string;
  totalCents?: number;
  items: NbaOrderItem[];
}

export interface NbaEvidenceEvent {
  id: string;
  type: string;
  occurredAt: string;
  summary: string;
}

export interface NbaEngagement {
  score: number;
  components: Record<string, number>;
}

/**
 * The only product representation exposed to the model. Prices are integers so
 * neither the model nor floating point arithmetic can subtly change them.
 */
export interface CanonicalMenuItem {
  id: string;
  name: string;
  category: string;
  description?: string;
  priceCents: number;
  currency: string;
  tags?: string[];
}

export interface NbaAnalysisInput {
  customer: NbaCustomer;
  profileFacts?: NbaProfileFact[];
  engagement: NbaEngagement;
  orders: NbaOrder[];
  events: NbaEvidenceEvent[];
  menuItems: CanonicalMenuItem[];
  /** ISO-8601 timestamp used instead of letting the model guess the current time. */
  now: string;
  locale?: string;
}

/**
 * All fields are required (nullable where appropriate) to keep Structured
 * Outputs strict and make decisions straightforward to audit.
 */
export interface NbaDecision {
  customerId: string;
  actionType: NbaActionType;
  targetOrderId: string | null;
  productIds: string[];
  evidenceEventIds: string[];
  timing: NbaTiming;
  rationale: string;
  messageBrief: string;
}

export interface NbaUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  cachedInputTokens: number;
  reasoningTokens: number;
}

export type NbaFallbackReason = "missing_api_key" | "api_error";

export interface NbaGenerationMetadata {
  source: "openai" | "deterministic_fallback";
  model: string;
  responseId: string | null;
  responseIds: string[];
  usage: NbaUsage;
  attempts: 0 | 1 | 2;
  validationRetries: 0 | 1;
  fallbackReason?: NbaFallbackReason;
  fallbackDetail?: string;
}

export interface NbaGenerationResult {
  decision: NbaDecision;
  metadata: NbaGenerationMetadata;
}

export interface SafeMessageLineItem {
  id: string;
  name: string;
  quantity: number;
  unitPriceCents: number;
  subtotalCents: number;
  currency: string;
}

export interface SafeCustomerMessage {
  text: string;
  lineItems: SafeMessageLineItem[];
  totalCents: number | null;
  currency: string | null;
}

/**
 * JSON Schema sent directly to the Responses API `text.format` field.
 * It intentionally mirrors NbaDecision and disallows extra properties.
 */
export const NBA_DECISION_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    customerId: { type: "string" },
    actionType: { type: "string", enum: [...NBA_ACTION_TYPES] },
    targetOrderId: {
      anyOf: [{ type: "string" }, { type: "null" }],
    },
    productIds: {
      type: "array",
      items: { type: "string" },
    },
    evidenceEventIds: {
      type: "array",
      items: { type: "string" },
    },
    timing: { type: "string", enum: [...NBA_TIMINGS] },
    rationale: { type: "string" },
    messageBrief: { type: "string" },
  },
  required: [
    "customerId",
    "actionType",
    "targetOrderId",
    "productIds",
    "evidenceEventIds",
    "timing",
    "rationale",
    "messageBrief",
  ],
} as const;

export const EMPTY_NBA_USAGE: NbaUsage = {
  inputTokens: 0,
  outputTokens: 0,
  totalTokens: 0,
  cachedInputTokens: 0,
  reasoningTokens: 0,
};
