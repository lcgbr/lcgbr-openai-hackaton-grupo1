import {
  composeSafeCustomerMessage,
  generateNextBestAction,
  type NbaAnalysisInput,
  type NbaDecision,
  type NbaGenerationResult,
  type SafeCustomerMessage,
} from "@/lib/ai";
import {
  DEMO_CUSTOMERS,
  DEMO_ENGAGEMENT_SNAPSHOTS,
  DEMO_MENU_ITEMS,
  DEMO_REFERENCE_DATE,
  getCustomerDemoContext,
} from "@/lib/data/seed";
import { selectTopEngagedCustomers } from "@/lib/domain/scoring";

export const dynamic = "force-dynamic";

type UiRecommendation = {
  id: string;
  customerId: string;
  actionType: "REPEAT_ORDER" | "RECOMMEND_ITEM" | "REENGAGE" | "NO_ACTION";
  title: string;
  rationale: string;
  message: string;
  evidence: string[];
  productIds: string[];
  targetOrderId: string | null;
  timing: "NOW" | "NEXT_EXPECTED_WINDOW" | "LATER";
  totalCents: number | null;
  mode: "openai" | "fallback";
  status: "PENDING_APPROVAL";
  contextUsed: Array<"PROFILE" | "PURCHASE_HISTORY" | "RECENT_EVENTS" | "ENGAGEMENT">;
};

type AnalysisResult = {
  recommendation: UiRecommendation;
  usage: NbaGenerationResult["metadata"]["usage"];
  model: string;
  decision: NbaDecision;
  metadata: NbaGenerationResult["metadata"];
};

export async function POST(request: Request) {
  let payload: { topN?: unknown };
  try {
    payload = (await request.json()) as { topN?: unknown };
  } catch {
    return Response.json({ error: "Corpo JSON inválido." }, { status: 400 });
  }

  const topN = typeof payload.topN === "number" ? payload.topN : 5;
  if (!Number.isInteger(topN) || topN < 1 || topN > DEMO_CUSTOMERS.length) {
    return Response.json(
      { error: `topN deve estar entre 1 e ${DEMO_CUSTOMERS.length}.` },
      { status: 400 },
    );
  }

  const runId = `nba-run-${crypto.randomUUID()}`;
  const ranked = selectTopEngagedCustomers(DEMO_ENGAGEMENT_SNAPSHOTS, topN);
  const results = await mapWithConcurrency(ranked, 2, async (rankedCustomer) => {
    const context = getCustomerDemoContext(rankedCustomer.customerId);
    if (!context?.engagement) throw new Error("Contexto sintético incompleto.");

    const input = toNbaInput(context);
    const generated = await generateNextBestAction(input);
    const safeMessage = composeSafeCustomerMessage(generated.decision, input);
    return toUiRecommendation(
      generated,
      input,
      safeMessage,
      `rec-${crypto.randomUUID()}`,
    );
  });

  const first = results[0];
  const usage = results.reduce(
    (total, item) => ({
      inputTokens: total.inputTokens + item.usage.inputTokens,
      outputTokens: total.outputTokens + item.usage.outputTokens,
      totalTokens: total.totalTokens + item.usage.totalTokens,
    }),
    { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
  );
  const mode = results.some((item) => item.recommendation.mode === "openai")
    ? "openai"
    : "fallback";
  const persistence = await persistAnalysis({
    runId,
    topN,
    mode,
    usage,
    rankedCustomerIds: ranked.map((item) => item.customerId),
    results,
  });

  return Response.json({
    ok: true,
    mode,
    topN,
    model: first?.model ?? process.env.OPENAI_MODEL ?? "gpt-5.4-mini",
    usage,
    recommendation: first?.recommendation,
    recommendations: results.map((item) => item.recommendation),
    analyzedCustomerIds: ranked.map((item) => item.customerId),
    persistence,
  });
}

function toNbaInput(
  context: NonNullable<ReturnType<typeof getCustomerDemoContext>>,
): NbaAnalysisInput {
  return {
    customer: {
      id: context.customer.id,
      displayName: context.customer.displayName.split(" ")[0],
    },
    profileFacts: context.facts.map((fact) => ({
      key: fact.type,
      value: fact.valueText ?? (typeof fact.value === "string" ? fact.value : JSON.stringify(fact.value)),
      sourceEventId: fact.sourceEventId,
      confidence: fact.confidence,
    })),
    engagement: {
      score: context.engagement?.score ?? 0,
      components: {
        recency: context.engagement?.components.recency ?? 0,
        frequency: context.engagement?.components.frequency ?? 0,
        regularity: context.engagement?.components.regularity ?? 0,
        interaction: context.engagement?.components.interaction ?? 0,
        value: context.engagement?.components.value ?? 0,
      },
    },
    orders: context.orders
      .slice()
      .sort((left, right) => Date.parse(right.placedAt) - Date.parse(left.placedAt))
      .slice(0, 8)
      .map((order) => ({
        id: order.id,
        occurredAt: order.placedAt,
        status: order.status,
        totalCents: order.totalCents,
        items: order.items.map((item) => ({
          menuItemId: item.menuItemId,
          quantity: item.quantity,
          unitPriceCents: item.unitPriceCents,
          modifications: Object.entries(item.customizations).map(([key, value]) => `${key}: ${String(value)}`),
        })),
      })),
    events: context.events
      .slice()
      .sort((left, right) => Date.parse(right.occurredAt) - Date.parse(left.occurredAt))
      .slice(0, 12)
      .map((event) => ({
        id: event.id,
        type: event.type,
        occurredAt: event.occurredAt,
        summary: summarizeEvent(event.type, event.payload, event.occurredAt),
      })),
    menuItems: DEMO_MENU_ITEMS.map((item) => ({
      id: item.id,
      name: item.name,
      category: item.category,
      description: item.description,
      priceCents: item.priceCents,
      currency: "BRL",
      tags: item.tags,
    })),
    now: DEMO_REFERENCE_DATE,
    locale: "pt-BR",
  };
}

function toUiRecommendation(
  generated: NbaGenerationResult,
  input: NbaAnalysisInput,
  safeMessage: SafeCustomerMessage | null,
  recommendationId: string,
): AnalysisResult {
  const decision = generated.decision;
  const eventsById = new Map(input.events.map((event) => [event.id, event.summary]));
  const evidence = decision.evidenceEventIds
    .map((id) => eventsById.get(id))
    .filter((item): item is string => Boolean(item));

  if (evidence.length === 0) {
    evidence.push(
      `Engagement score ${Math.round(input.engagement.score)}`,
      `${input.orders.length} pedidos recentes considerados`,
    );
  }

  return {
    recommendation: {
      id: recommendationId,
      customerId: decision.customerId,
      actionType: decision.actionType,
      title: actionTitle(decision.actionType),
      rationale: decision.rationale,
      message: safeMessage?.text ?? "Nenhuma ação deve ser enviada agora.",
      evidence: evidence.slice(0, 4),
      productIds: decision.productIds,
      targetOrderId: decision.targetOrderId,
      timing: decision.timing,
      totalCents: safeMessage?.totalCents ?? null,
      mode: generated.metadata.source === "openai" ? "openai" : "fallback",
      status: "PENDING_APPROVAL",
      contextUsed: ["PROFILE", "PURCHASE_HISTORY", "RECENT_EVENTS", "ENGAGEMENT"],
    },
    usage: generated.metadata.usage,
    model: generated.metadata.model,
    decision,
    metadata: generated.metadata,
  };
}

function actionTitle(action: UiRecommendation["actionType"]) {
  switch (action) {
    case "REPEAT_ORDER":
      return "Antecipar o pedido habitual";
    case "RECOMMEND_ITEM":
      return "Recomendar um complemento";
    case "REENGAGE":
      return "Reabrir a conversa";
    case "NO_ACTION":
      return "Não agir neste momento";
  }
}

function summarizeEvent(
  type: string,
  payload: Record<string, unknown>,
  occurredAt: string,
) {
  if (typeof payload.summary === "string") return payload.summary;
  if (typeof payload.message === "string") return payload.message;
  if (typeof payload.content === "string") return payload.content;
  const date = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(occurredAt));
  const orderId = typeof payload.orderId === "string" ? payload.orderId : "pedido";
  if (type === "ORDER_DELIVERED") return `${orderId} entregue em ${date}`;
  if (type === "ORDER_PLACED") return `${orderId} realizado em ${date}`;
  if (type === "MESSAGE_INBOUND" && typeof payload.text === "string") {
    return `Cliente escreveu: “${payload.text}”`;
  }
  if (type === "PROFILE_IMPORTED") return "Perfil inicial vinculado ao canal";
  const serialized = JSON.stringify(payload);
  return serialized.length > 180 ? `${serialized.slice(0, 177)}…` : serialized;
}

async function persistAnalysis(args: {
  runId: string;
  topN: number;
  mode: "openai" | "fallback";
  usage: { inputTokens: number; outputTokens: number; totalTokens: number };
  rankedCustomerIds: string[];
  results: AnalysisResult[];
}): Promise<"d1" | "unavailable"> {
  try {
    const {
      ensureDemoSeeded,
      recordNbaRun,
      recordRecommendation,
    } = await import("@/lib/data/d1-repository");
    await ensureDemoSeeded();
    const first = args.results[0];
    await recordNbaRun({
      id: args.runId,
      topN: args.topN,
      model: first?.model ?? process.env.OPENAI_MODEL ?? "gpt-5.4-mini",
      source: args.mode === "openai" ? "openai" : "deterministic_fallback",
      responseId: first?.metadata.responseId ?? null,
      promptVersion: "nba-v1",
      status: "COMPLETED",
      inputTokens: args.usage.inputTokens,
      outputTokens: args.usage.outputTokens,
      metadata: {
        totalTokens: args.usage.totalTokens,
        analyzedCustomerIds: args.rankedCustomerIds,
      },
    });
    await Promise.all(
      args.results.map((item) =>
        recordRecommendation({
          id: item.recommendation.id,
          customerId: item.decision.customerId,
          nbaRunId: args.runId,
          actionType: item.decision.actionType,
          targetOrderId: item.decision.targetOrderId,
          productIds: item.decision.productIds,
          evidenceEventIds: item.decision.evidenceEventIds,
          timing: item.decision.timing,
          rationale: item.decision.rationale,
          message: item.recommendation.message,
          messageBrief: item.decision.messageBrief,
          status: "PENDING_APPROVAL",
          metadata: { source: item.metadata.source },
        }),
      ),
    );
    return "d1";
  } catch (error) {
    console.warn("NBA completed without D1 persistence", error);
    return "unavailable";
  }
}

async function mapWithConcurrency<T, R>(
  values: readonly T[],
  concurrency: number,
  mapper: (value: T, index: number) => Promise<R>,
): Promise<R[]> {
  const output = new Array<R>(values.length);
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(concurrency, values.length) }, async () => {
    while (nextIndex < values.length) {
      const index = nextIndex++;
      output[index] = await mapper(values[index], index);
    }
  });
  await Promise.all(workers);
  return output;
}
