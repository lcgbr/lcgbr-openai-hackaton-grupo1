import { and, asc, count, desc, eq, inArray, like, lte, sql } from "drizzle-orm";

import { getDb } from "../../db";
import {
  auditEvents,
  channelIdentities,
  customers,
  engagementSnapshots,
  events,
  integrationCursors,
  menuItems,
  messageSchedules,
  nbaRuns,
  orderItems,
  orders,
  profileFacts,
  recommendations,
} from "../../db/schema";
import type {
  AuditEventRow,
  ChannelIdentityRow,
  CustomerRow,
  EngagementSnapshotRow,
  EventRow,
  MenuItemRow,
  MessageScheduleRow,
  NbaRunRow,
  OrderItemRow,
  OrderRow,
  ProfileFactRow,
  RecommendationRow,
} from "../../db/schema";
import type { Channel, RecommendationAction } from "../domain/types";
import {
  DEMO_CHANNEL_IDENTITIES,
  DEMO_CUSTOMERS,
  DEMO_ENGAGEMENT_SNAPSHOTS,
  DEMO_EVENTS,
  DEMO_MENU_ITEMS,
  DEMO_ORDER_ITEM_ROWS,
  DEMO_ORDER_ROWS,
  DEMO_PROFILE_FACTS,
} from "./seed";

export type AppDatabase = ReturnType<typeof getDb>;
export type NbaTiming = "NOW" | "NEXT_EXPECTED_WINDOW" | "LATER";
export type MessageScheduleStatus =
  | "SCHEDULED"
  | "SENDING"
  | "SENT"
  | "FAILED"
  | "CANCELLED";

// Local D1/SQLite builds can enforce a low bound-variable limit. Eight rows
// keeps even the widest table comfortably below it.
const INSERT_CHUNK_SIZE = 8;

function nowIso() {
  return new Date().toISOString();
}

function createId(prefix: string) {
  return `${prefix}-${crypto.randomUUID()}`;
}

async function insertInChunks<T>(
  values: readonly T[],
  insert: (chunk: T[]) => PromiseLike<unknown>,
) {
  for (let index = 0; index < values.length; index += INSERT_CHUNK_SIZE) {
    await insert(values.slice(index, index + INSERT_CHUNK_SIZE));
  }
}

export interface SeedResult {
  seeded: boolean;
  customers: number;
  menuItems: number;
  orders: number;
  events: number;
}

/**
 * Populates a completely empty customer database with the deterministic demo.
 * Existing databases are never cleared or overwritten.
 */
export async function ensureDemoSeeded(
  database: AppDatabase = getDb(),
): Promise<SeedResult> {
  const [
    customerCount,
    menuCount,
    identityCount,
    eventCount,
    factCount,
    orderCount,
    itemCount,
    engagementCount,
  ] = await Promise.all([
    database.select({ total: count() }).from(customers),
    database.select({ total: count() }).from(menuItems),
    database.select({ total: count() }).from(channelIdentities),
    database.select({ total: count() }).from(events),
    database.select({ total: count() }).from(profileFacts),
    database.select({ total: count() }).from(orders),
    database.select({ total: count() }).from(orderItems),
    database.select({ total: count() }).from(engagementSnapshots),
  ]);
  const complete =
    customerCount[0].total >= DEMO_CUSTOMERS.length &&
    menuCount[0].total >= DEMO_MENU_ITEMS.length &&
    identityCount[0].total >= DEMO_CHANNEL_IDENTITIES.length &&
    eventCount[0].total >= DEMO_EVENTS.length &&
    factCount[0].total >= DEMO_PROFILE_FACTS.length &&
    orderCount[0].total >= DEMO_ORDER_ROWS.length &&
    itemCount[0].total >= DEMO_ORDER_ITEM_ROWS.length &&
    engagementCount[0].total >= DEMO_ENGAGEMENT_SNAPSHOTS.length;
  if (complete) {
    return {
      seeded: false,
      customers: customerCount[0].total,
      menuItems: menuCount[0].total,
      orders: orderCount[0].total,
      events: eventCount[0].total,
    };
  }

  // Stable IDs plus ON CONFLICT make concurrent first requests safe to retry.
  await insertInChunks(DEMO_CUSTOMERS, (chunk) =>
    database.insert(customers).values(chunk).onConflictDoNothing(),
  );
  await insertInChunks(DEMO_MENU_ITEMS, (chunk) =>
    database.insert(menuItems).values(chunk).onConflictDoNothing(),
  );
  await insertInChunks(DEMO_CHANNEL_IDENTITIES, (chunk) =>
    database.insert(channelIdentities).values(chunk).onConflictDoNothing(),
  );
  await insertInChunks(DEMO_EVENTS, (chunk) =>
    database.insert(events).values(chunk).onConflictDoNothing(),
  );
  await insertInChunks(DEMO_PROFILE_FACTS, (chunk) =>
    database.insert(profileFacts).values(chunk).onConflictDoNothing(),
  );
  await insertInChunks(DEMO_ORDER_ROWS, (chunk) =>
    database.insert(orders).values(chunk).onConflictDoNothing(),
  );
  await insertInChunks(DEMO_ORDER_ITEM_ROWS, (chunk) =>
    database.insert(orderItems).values(chunk).onConflictDoNothing(),
  );
  await insertInChunks(
    DEMO_ENGAGEMENT_SNAPSHOTS.map((snapshot) => ({
      ...snapshot,
      components: { ...snapshot.components },
    })),
    (chunk) => database.insert(engagementSnapshots).values(chunk).onConflictDoNothing(),
  );

  return {
    seeded: true,
    customers: DEMO_CUSTOMERS.length,
    menuItems: DEMO_MENU_ITEMS.length,
    orders: DEMO_ORDER_ROWS.length,
    events: DEMO_EVENTS.length,
  };
}

export interface OrderWithItems extends OrderRow {
  items: OrderItemRow[];
}

export interface CustomerMemory extends CustomerRow {
  identities: ChannelIdentityRow[];
  facts: ProfileFactRow[];
  events: EventRow[];
  orders: OrderWithItems[];
  latestEngagement?: EngagementSnapshotRow;
}

export interface TelegramCustomerIdentityInput {
  externalUserId: string;
  externalChatId: string;
  username?: string | null;
}

/** Resolves a Telegram sender to the durable customer profile linked to it. */
export async function getCustomerMemoryByTelegramIdentity(
  input: TelegramCustomerIdentityInput,
  database: AppDatabase = getDb(),
): Promise<CustomerMemory | undefined> {
  const candidates = [
    { field: channelIdentities.externalUserId, value: input.externalUserId },
    { field: channelIdentities.externalChatId, value: input.externalChatId },
    ...(input.username
      ? [{ field: channelIdentities.username, value: input.username }]
      : []),
  ];

  let identity: ChannelIdentityRow | undefined;
  for (const candidate of candidates) {
    [identity] = await database
      .select()
      .from(channelIdentities)
      .where(
        and(
          eq(channelIdentities.channel, "TELEGRAM"),
          eq(candidate.field, candidate.value),
        ),
      )
      .orderBy(desc(channelIdentities.linkedAt))
      .limit(1);
    if (identity) break;
  }
  if (!identity) return undefined;

  const [customer, identities, facts, eventRows, orderRows] = await Promise.all([
    database
      .select()
      .from(customers)
      .where(eq(customers.id, identity.customerId))
      .limit(1),
    database
      .select()
      .from(channelIdentities)
      .where(eq(channelIdentities.customerId, identity.customerId)),
    database
      .select()
      .from(profileFacts)
      .where(eq(profileFacts.customerId, identity.customerId)),
    database
      .select()
      .from(events)
      .where(eq(events.customerId, identity.customerId))
      .orderBy(desc(events.occurredAt))
      .limit(30),
    database
      .select()
      .from(orders)
      .where(eq(orders.customerId, identity.customerId))
      .orderBy(desc(orders.placedAt))
      .limit(12),
  ]);
  if (!customer[0]) return undefined;

  const itemRows = orderRows.length
    ? await database
        .select()
        .from(orderItems)
        .where(inArray(orderItems.orderId, orderRows.map((order) => order.id)))
    : [];
  const [latestEngagement] = await database
    .select()
    .from(engagementSnapshots)
    .where(eq(engagementSnapshots.customerId, identity.customerId))
    .orderBy(desc(engagementSnapshots.calculatedAt))
    .limit(1);

  return {
    ...customer[0],
    identities,
    facts,
    events: eventRows,
    orders: orderRows.map((order) => ({
      ...order,
      items: itemRows.filter((item) => item.orderId === order.id),
    })),
    latestEngagement,
  };
}

export async function recordTelegramConversationEvent(
  input: {
    customerId: string;
    updateId: number;
    direction: "inbound" | "outbound";
    text: string;
    metadata?: Record<string, unknown>;
  },
  database: AppDatabase = getDb(),
) {
  const occurredAt = nowIso();
  const externalId = `telegram:${input.updateId}:${input.direction}`;
  const [saved] = await database
    .insert(events)
    .values({
      id: `event-${externalId}`,
      customerId: input.customerId,
      type: input.direction === "inbound" ? "MESSAGE_INBOUND" : "MESSAGE_OUTBOUND",
      source: "TELEGRAM",
      externalId,
      payload: { text: input.text, ...input.metadata },
      occurredAt,
      createdAt: occurredAt,
    })
    .onConflictDoNothing()
    .returning();
  return saved;
}

export interface RankingEntry {
  rank: number;
  customerId: string;
  displayName: string;
  score: number;
  components: Record<string, number>;
  calculatedAt: string;
}

export interface DashboardSnapshot {
  generatedAt: string;
  customers: CustomerMemory[];
  ranking: RankingEntry[];
  menuItems: MenuItemRow[];
  recentEvents: EventRow[];
  nbaRuns: NbaRunRow[];
  recommendations: RecommendationRow[];
  auditEvents: AuditEventRow[];
  totals: {
    customers: number;
    menuItems: number;
    orders: number;
    events: number;
    recommendations: number;
  };
}

/** Returns one denormalized read model so the demo UI needs only one data call. */
export async function getDashboardSnapshot(
  database: AppDatabase = getDb(),
): Promise<DashboardSnapshot> {
  await ensureDemoSeeded(database);

  const [
    customerRows,
    identityRows,
    factRows,
    orderRows,
    itemRows,
    snapshotRows,
    menuRows,
    eventRows,
    runRows,
    recommendationRows,
    auditRows,
    eventTotalRows,
    recommendationTotalRows,
  ] = await Promise.all([
    database.select().from(customers),
    database.select().from(channelIdentities),
    database.select().from(profileFacts),
    database.select().from(orders).orderBy(desc(orders.placedAt)),
    database.select().from(orderItems),
    database
      .select()
      .from(engagementSnapshots)
      .orderBy(desc(engagementSnapshots.calculatedAt)),
    database.select().from(menuItems),
    database.select().from(events).orderBy(desc(events.occurredAt)).limit(80),
    database.select().from(nbaRuns).orderBy(desc(nbaRuns.startedAt)).limit(20),
    database
      .select()
      .from(recommendations)
      .orderBy(desc(recommendations.createdAt))
      .limit(100),
    database.select().from(auditEvents).orderBy(desc(auditEvents.occurredAt)).limit(100),
    database.select({ total: count() }).from(events),
    database.select({ total: count() }).from(recommendations),
  ]);

  const latestEngagementByCustomer = new Map<string, EngagementSnapshotRow>();
  for (const snapshot of snapshotRows) {
    if (!latestEngagementByCustomer.has(snapshot.customerId)) {
      latestEngagementByCustomer.set(snapshot.customerId, snapshot);
    }
  }

  const customerMemories: CustomerMemory[] = customerRows.map((customer) => ({
    ...customer,
    identities: identityRows.filter((identity) => identity.customerId === customer.id),
    facts: factRows.filter((fact) => fact.customerId === customer.id),
    events: eventRows.filter((event) => event.customerId === customer.id),
    orders: orderRows
      .filter((order) => order.customerId === customer.id)
      .map((order) => ({
        ...order,
        items: itemRows.filter((item) => item.orderId === order.id),
      })),
    latestEngagement: latestEngagementByCustomer.get(customer.id),
  }));

  const nameByCustomer = new Map(customerRows.map((customer) => [customer.id, customer.displayName]));
  const ranking: RankingEntry[] = [...latestEngagementByCustomer.values()]
    .sort((left, right) => right.score - left.score || left.customerId.localeCompare(right.customerId))
    .map((snapshot, index) => ({
      rank: index + 1,
      customerId: snapshot.customerId,
      displayName: nameByCustomer.get(snapshot.customerId) ?? snapshot.customerId,
      score: snapshot.score,
      components: snapshot.components,
      calculatedAt: snapshot.calculatedAt,
    }));

  return {
    generatedAt: nowIso(),
    customers: customerMemories,
    ranking,
    menuItems: menuRows,
    recentEvents: eventRows,
    nbaRuns: runRows,
    recommendations: recommendationRows,
    auditEvents: auditRows,
    totals: {
      customers: customerRows.length,
      menuItems: menuRows.length,
      orders: orderRows.length,
      events: eventTotalRows[0].total,
      recommendations: recommendationTotalRows[0].total,
    },
  };
}

export interface RecordAuditEventInput {
  id?: string;
  action: string;
  actorType: "AI" | "CUSTOMER" | "ESTABLISHMENT" | "SYSTEM";
  actorId?: string | null;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
  occurredAt?: string;
}

export async function recordAuditEvent(
  input: RecordAuditEventInput,
  database: AppDatabase = getDb(),
) {
  const row = {
    id: input.id ?? createId("audit"),
    action: input.action,
    actorType: input.actorType,
    actorId: input.actorId ?? null,
    entityType: input.entityType,
    entityId: input.entityId,
    metadata: input.metadata ?? {},
    occurredAt: input.occurredAt ?? nowIso(),
  };
  const [saved] = await database.insert(auditEvents).values(row).onConflictDoNothing().returning();
  return saved ?? row;
}

export interface RecordNbaRunInput {
  id?: string;
  topN: number;
  model: string;
  source?: "openai" | "deterministic_fallback";
  responseId?: string | null;
  promptVersion?: string;
  status?: "RUNNING" | "COMPLETED" | "FAILED";
  inputTokens?: number;
  outputTokens?: number;
  error?: string | null;
  metadata?: Record<string, unknown>;
  startedAt?: string;
  completedAt?: string | null;
}

export async function recordNbaRun(
  input: RecordNbaRunInput,
  database: AppDatabase = getDb(),
) {
  const id = input.id ?? createId("nba-run");
  const startedAt = input.startedAt ?? nowIso();
  const row = {
    id,
    topN: input.topN,
    model: input.model,
    source: input.source ?? "openai",
    responseId: input.responseId ?? null,
    promptVersion: input.promptVersion ?? "nba-v1",
    status: input.status ?? "COMPLETED",
    inputTokens: input.inputTokens ?? 0,
    outputTokens: input.outputTokens ?? 0,
    error: input.error ?? null,
    metadata: input.metadata ?? {},
    startedAt,
    completedAt:
      input.completedAt === undefined
        ? input.status === "RUNNING"
          ? null
          : nowIso()
        : input.completedAt,
  };
  const [saved] = await database.insert(nbaRuns).values(row).returning();
  await recordAuditEvent(
    {
      action: "NBA_RUN_RECORDED",
      actorType: "AI",
      actorId: input.model,
      entityType: "NBA_RUN",
      entityId: id,
      metadata: {
        topN: input.topN,
        source: row.source,
        responseId: row.responseId,
        inputTokens: row.inputTokens,
        outputTokens: row.outputTokens,
        status: row.status,
      },
      occurredAt: startedAt,
    },
    database,
  );
  return saved;
}

export interface RecordRecommendationInput {
  id?: string;
  customerId: string;
  nbaRunId: string;
  actionType: RecommendationAction;
  targetOrderId?: string | null;
  productIds: string[];
  evidenceEventIds: string[];
  timing: NbaTiming;
  rationale: string;
  message?: string | null;
  messageBrief?: string | null;
  status?: "DRAFT" | "PENDING_APPROVAL" | "APPROVED";
  metadata?: Record<string, unknown>;
}

export async function recordRecommendation(
  input: RecordRecommendationInput,
  database: AppDatabase = getDb(),
) {
  const [customer] = await database
    .select({ id: customers.id })
    .from(customers)
    .where(eq(customers.id, input.customerId))
    .limit(1);
  if (!customer) throw new Error(`Cliente inexistente: ${input.customerId}`);

  const [run] = await database
    .select({ id: nbaRuns.id })
    .from(nbaRuns)
    .where(eq(nbaRuns.id, input.nbaRunId))
    .limit(1);
  if (!run) throw new Error(`Execução NBA inexistente: ${input.nbaRunId}`);

  if (input.targetOrderId) {
    const [targetOrder] = await database
      .select({ customerId: orders.customerId })
      .from(orders)
      .where(eq(orders.id, input.targetOrderId))
      .limit(1);
    if (!targetOrder || targetOrder.customerId !== input.customerId) {
      throw new Error("O pedido-alvo não pertence ao cliente da recomendação");
    }
  }

  const productIds = [...new Set(input.productIds)];
  if (productIds.length > 0) {
    const products = await database
      .select({ id: menuItems.id })
      .from(menuItems)
      .where(inArray(menuItems.id, productIds));
    if (products.length !== productIds.length) {
      throw new Error("A recomendação contém produto fora do cardápio");
    }
  }

  const evidenceEventIds = [...new Set(input.evidenceEventIds)];
  if (evidenceEventIds.length > 0) {
    const evidence = await database
      .select({ id: events.id, customerId: events.customerId })
      .from(events)
      .where(inArray(events.id, evidenceEventIds));
    if (
      evidence.length !== evidenceEventIds.length ||
      evidence.some((event) => event.customerId !== input.customerId)
    ) {
      throw new Error("A recomendação contém evidência inválida para o cliente");
    }
  }

  const id = input.id ?? createId("recommendation");
  const timestamp = nowIso();
  const row = {
    id,
    customerId: input.customerId,
    nbaRunId: input.nbaRunId,
    actionType: input.actionType,
    targetOrderId: input.targetOrderId ?? null,
    resultOrderId: null,
    productIds,
    evidenceEventIds,
    timing: input.timing,
    rationale: input.rationale,
    message: input.message ?? input.messageBrief ?? null,
    status: input.status ?? "PENDING_APPROVAL",
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  const [saved] = await database.insert(recommendations).values(row).returning();
  await recordAuditEvent(
    {
      action: "RECOMMENDATION_RECORDED",
      actorType: "AI",
      entityType: "RECOMMENDATION",
      entityId: id,
      metadata: {
        customerId: input.customerId,
        nbaRunId: input.nbaRunId,
        actionType: input.actionType,
        productIds,
        evidenceEventIds,
        ...input.metadata,
      },
      occurredAt: timestamp,
    },
    database,
  );
  return saved;
}

export async function approveRecommendation(
  recommendationId: string,
  actorId = "establishment-demo",
  database: AppDatabase = getDb(),
) {
  const timestamp = nowIso();
  const [saved] = await database
    .update(recommendations)
    .set({ status: "APPROVED", updatedAt: timestamp })
    .where(eq(recommendations.id, recommendationId))
    .returning();
  if (!saved) throw new Error(`Recomendação inexistente: ${recommendationId}`);
  await recordAuditEvent(
    {
      action: "RECOMMENDATION_APPROVED",
      actorType: "ESTABLISHMENT",
      actorId,
      entityType: "RECOMMENDATION",
      entityId: recommendationId,
      occurredAt: timestamp,
    },
    database,
  );
  return saved;
}

export interface CreateMessageScheduleInput {
  id?: string;
  recommendationId: string;
  scheduledFor: string;
  timezone: string;
}

/**
 * Persists a delivery using only the canonical recommendation stored in D1.
 * The stable id supplied by the scheduling service makes retries idempotent.
 */
export async function createMessageSchedule(
  input: CreateMessageScheduleInput,
  database: AppDatabase = getDb(),
): Promise<MessageScheduleRow> {
  const [recommendation] = await database
    .select()
    .from(recommendations)
    .where(eq(recommendations.id, input.recommendationId))
    .limit(1);
  if (!recommendation) {
    throw new Error(`Recomendação inexistente: ${input.recommendationId}`);
  }
  if (recommendation.actionType === "NO_ACTION") {
    throw new Error("Uma recomendação NO_ACTION não pode ser agendada");
  }

  const canonicalMessage = recommendation.message?.trim();
  if (!canonicalMessage) {
    throw new Error("A recomendação não contém mensagem canônica");
  }

  const timestamp = nowIso();
  const id = input.id ?? createId("schedule");
  const row = {
    id,
    recommendationId: recommendation.id,
    customerId: recommendation.customerId,
    channel: "TELEGRAM",
    scheduledFor: input.scheduledFor,
    timezone: input.timezone,
    status: "SCHEDULED" satisfies MessageScheduleStatus,
    messageSnapshot: canonicalMessage,
    attempts: 0,
    lastError: null,
    sentMessageId: null,
    sentAt: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  const [inserted] = await database
    .insert(messageSchedules)
    .values(row)
    .onConflictDoNothing()
    .returning();
  if (!inserted) {
    const [existing] = await database
      .select()
      .from(messageSchedules)
      .where(eq(messageSchedules.id, id))
      .limit(1);
    if (
      !existing ||
      existing.recommendationId !== row.recommendationId ||
      existing.scheduledFor !== row.scheduledFor ||
      existing.timezone !== row.timezone
    ) {
      throw new Error("Conflito ao criar agendamento idempotente");
    }
    return existing;
  }

  await database
    .update(recommendations)
    .set({ status: "APPROVED", updatedAt: timestamp })
    .where(eq(recommendations.id, recommendation.id));
  await recordAuditEvent(
    {
      id: `audit-schedule-created-${id}`,
      action: "MESSAGE_SCHEDULED",
      actorType: "ESTABLISHMENT",
      actorId: "establishment-demo",
      entityType: "MESSAGE_SCHEDULE",
      entityId: id,
      metadata: {
        recommendationId: recommendation.id,
        customerId: recommendation.customerId,
        channel: row.channel,
        scheduledFor: row.scheduledFor,
        timezone: row.timezone,
      },
      occurredAt: timestamp,
    },
    database,
  );
  return inserted;
}

export async function listMessageSchedules(
  limit = 100,
  database: AppDatabase = getDb(),
): Promise<MessageScheduleRow[]> {
  return database
    .select()
    .from(messageSchedules)
    .orderBy(desc(messageSchedules.createdAt))
    .limit(limit);
}

export async function cancelMessageSchedule(
  scheduleId: string,
  database: AppDatabase = getDb(),
): Promise<MessageScheduleRow> {
  const timestamp = nowIso();
  const [saved] = await database
    .update(messageSchedules)
    .set({ status: "CANCELLED", updatedAt: timestamp })
    .where(
      and(
        eq(messageSchedules.id, scheduleId),
        eq(messageSchedules.status, "SCHEDULED"),
      ),
    )
    .returning();
  if (!saved) {
    throw new Error(`Agendamento inexistente ou não cancelável: ${scheduleId}`);
  }
  await recordAuditEvent(
    {
      id: `audit-schedule-cancelled-${scheduleId}`,
      action: "MESSAGE_SCHEDULE_CANCELLED",
      actorType: "ESTABLISHMENT",
      actorId: "establishment-demo",
      entityType: "MESSAGE_SCHEDULE",
      entityId: scheduleId,
      occurredAt: timestamp,
    },
    database,
  );
  return saved;
}

/**
 * Claims due rows with a compare-and-set update. Concurrent dispatchers can
 * list the same rows, but only one can transition each row to SENDING.
 */
export async function claimDueMessageSchedules(
  asOf: string,
  limit = 20,
  database: AppDatabase = getDb(),
): Promise<MessageScheduleRow[]> {
  const candidates = await database
    .select({ id: messageSchedules.id })
    .from(messageSchedules)
    .where(
      and(
        eq(messageSchedules.status, "SCHEDULED"),
        lte(messageSchedules.scheduledFor, asOf),
      ),
    )
    .orderBy(asc(messageSchedules.scheduledFor))
    .limit(limit);

  const claimed: MessageScheduleRow[] = [];
  for (const candidate of candidates) {
    const [row] = await database
      .update(messageSchedules)
      .set({
        status: "SENDING",
        attempts: sql`${messageSchedules.attempts} + 1`,
        lastError: null,
        updatedAt: asOf,
      })
      .where(
        and(
          eq(messageSchedules.id, candidate.id),
          eq(messageSchedules.status, "SCHEDULED"),
        ),
      )
      .returning();
    if (row) claimed.push(row);
  }
  return claimed;
}

export interface CanonicalScheduleDelivery {
  schedule: MessageScheduleRow;
  recommendationId: string;
  customerId: string;
  message: string;
}

/** Re-reads the recommendation at dispatch time; request bodies are never trusted. */
export async function getCanonicalScheduleDelivery(
  scheduleId: string,
  database: AppDatabase = getDb(),
): Promise<CanonicalScheduleDelivery> {
  const [schedule] = await database
    .select()
    .from(messageSchedules)
    .where(eq(messageSchedules.id, scheduleId))
    .limit(1);
  if (!schedule || schedule.status !== "SENDING") {
    throw new Error(`Agendamento não está em envio: ${scheduleId}`);
  }
  const [recommendation] = await database
    .select({
      id: recommendations.id,
      customerId: recommendations.customerId,
      actionType: recommendations.actionType,
      message: recommendations.message,
    })
    .from(recommendations)
    .where(eq(recommendations.id, schedule.recommendationId))
    .limit(1);
  const message = recommendation?.message?.trim();
  if (
    !recommendation ||
    recommendation.customerId !== schedule.customerId ||
    recommendation.actionType === "NO_ACTION" ||
    !message ||
    message !== schedule.messageSnapshot
  ) {
    throw new Error("Recomendação canônica inválida para o agendamento");
  }
  return {
    schedule,
    recommendationId: recommendation.id,
    customerId: recommendation.customerId,
    message,
  };
}

export async function markMessageScheduleSent(
  scheduleId: string,
  result: { sentMessageId: string; simulated: boolean },
  database: AppDatabase = getDb(),
): Promise<MessageScheduleRow> {
  const timestamp = nowIso();
  const [saved] = await database
    .update(messageSchedules)
    .set({
      status: "SENT",
      sentMessageId: result.sentMessageId,
      sentAt: timestamp,
      lastError: null,
      updatedAt: timestamp,
    })
    .where(
      and(
        eq(messageSchedules.id, scheduleId),
        eq(messageSchedules.status, "SENDING"),
      ),
    )
    .returning();
  if (!saved) throw new Error(`Agendamento não pôde ser concluído: ${scheduleId}`);
  await recordAuditEvent(
    {
      id: `audit-schedule-sent-${scheduleId}`,
      action: result.simulated ? "MESSAGE_DISPATCH_SIMULATED" : "MESSAGE_DISPATCHED",
      actorType: "SYSTEM",
      entityType: "MESSAGE_SCHEDULE",
      entityId: scheduleId,
      metadata: { sentMessageId: result.sentMessageId, simulated: result.simulated },
      occurredAt: timestamp,
    },
    database,
  );
  return saved;
}

export async function markMessageScheduleFailed(
  scheduleId: string,
  error: string,
  database: AppDatabase = getDb(),
): Promise<MessageScheduleRow> {
  const timestamp = nowIso();
  const [saved] = await database
    .update(messageSchedules)
    .set({ status: "FAILED", lastError: error.slice(0, 500), updatedAt: timestamp })
    .where(
      and(
        eq(messageSchedules.id, scheduleId),
        eq(messageSchedules.status, "SENDING"),
      ),
    )
    .returning();
  if (!saved) throw new Error(`Falha de agendamento não pôde ser registrada: ${scheduleId}`);
  await recordAuditEvent(
    {
      id: `audit-schedule-failed-${scheduleId}`,
      action: "MESSAGE_DISPATCH_FAILED",
      actorType: "SYSTEM",
      entityType: "MESSAGE_SCHEDULE",
      entityId: scheduleId,
      metadata: { error: error.slice(0, 500) },
      occurredAt: timestamp,
    },
    database,
  );
  return saved;
}

export async function linkLiveTelegramIdentity(
  input: {
    customerId: string;
    externalUserId: string;
    externalChatId: string;
    username?: string | null;
  },
  database: AppDatabase = getDb(),
) {
  const timestamp = nowIso();
  const row = {
    id: `telegram-live-${input.externalUserId}`,
    customerId: input.customerId,
    channel: "TELEGRAM",
    externalUserId: input.externalUserId,
    externalChatId: input.externalChatId,
    username: input.username ?? null,
    linkedAt: timestamp,
  };
  const [saved] = await database
    .insert(channelIdentities)
    .values(row)
    .onConflictDoUpdate({
      target: [channelIdentities.channel, channelIdentities.externalUserId],
      set: {
        customerId: row.customerId,
        externalChatId: row.externalChatId,
        username: row.username,
        linkedAt: timestamp,
      },
    })
    .returning();
  return saved;
}

/** Seed identities are excluded; only chats actually linked through Telegram qualify. */
export async function getLiveTelegramChatIdForCustomer(
  customerId: string,
  database: AppDatabase = getDb(),
): Promise<string | undefined> {
  const [identity] = await database
    .select({ externalChatId: channelIdentities.externalChatId })
    .from(channelIdentities)
    .where(
      and(
        eq(channelIdentities.customerId, customerId),
        eq(channelIdentities.channel, "TELEGRAM"),
        like(channelIdentities.id, "telegram-live-%"),
      ),
    )
    .orderBy(desc(channelIdentities.linkedAt))
    .limit(1);
  return identity?.externalChatId;
}

export interface CanonicalRecommendationDelivery {
  recommendationId: string;
  customerId: string;
  message: string;
}

/** Resolves an immediate delivery entirely from trusted D1 state. */
export async function getCanonicalRecommendationDelivery(
  recommendationId: string,
  database: AppDatabase = getDb(),
): Promise<CanonicalRecommendationDelivery> {
  const [recommendation] = await database
    .select({
      id: recommendations.id,
      customerId: recommendations.customerId,
      actionType: recommendations.actionType,
      message: recommendations.message,
    })
    .from(recommendations)
    .where(eq(recommendations.id, recommendationId))
    .limit(1);
  const message = recommendation?.message?.trim();
  if (!recommendation || recommendation.actionType === "NO_ACTION" || !message) {
    throw new Error(`Recomendação não enviável: ${recommendationId}`);
  }
  return {
    recommendationId: recommendation.id,
    customerId: recommendation.customerId,
    message,
  };
}

export async function getIntegrationCursor(
  key: string,
  database: AppDatabase = getDb(),
): Promise<string | undefined> {
  const [cursor] = await database
    .select({ value: integrationCursors.value })
    .from(integrationCursors)
    .where(eq(integrationCursors.key, key))
    .limit(1);
  return cursor?.value;
}

export async function setIntegrationCursor(
  key: string,
  value: string,
  database: AppDatabase = getDb(),
) {
  const timestamp = nowIso();
  const [saved] = await database
    .insert(integrationCursors)
    .values({ key, value, updatedAt: timestamp })
    .onConflictDoUpdate({
      target: integrationCursors.key,
      set: { value, updatedAt: timestamp },
    })
    .returning();
  return saved;
}

export interface ConfirmRecommendationInput {
  recommendationId: string;
  channel?: Channel;
  addressLabel?: string;
}

/**
 * Creates the order represented by an accepted NBA. Stable derived IDs make
 * repeated Telegram callbacks return the same order instead of duplicating it.
 */
export async function confirmRecommendationOrder(
  input: ConfirmRecommendationInput,
  database: AppDatabase = getDb(),
): Promise<OrderWithItems> {
  const [recommendation] = await database
    .select()
    .from(recommendations)
    .where(eq(recommendations.id, input.recommendationId))
    .limit(1);
  if (!recommendation) {
    throw new Error(`Recomendação inexistente: ${input.recommendationId}`);
  }
  if (recommendation.actionType === "NO_ACTION") {
    throw new Error("Uma recomendação NO_ACTION não pode gerar pedido");
  }

  const orderId = recommendation.resultOrderId ?? `order-from-${recommendation.id}`;
  const [existingOrder] = await database
    .select()
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1);
  if (existingOrder && recommendation.resultOrderId) {
    const existingItems = await database
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, existingOrder.id));
    return { ...existingOrder, items: existingItems };
  }

  let sourceOrder: OrderRow | undefined;
  let sourceItems: OrderItemRow[] = [];
  if (recommendation.actionType === "REPEAT_ORDER") {
    if (!recommendation.targetOrderId) {
      throw new Error("REPEAT_ORDER exige um pedido-alvo");
    }
    [sourceOrder] = await database
      .select()
      .from(orders)
      .where(eq(orders.id, recommendation.targetOrderId))
      .limit(1);
    if (!sourceOrder || sourceOrder.customerId !== recommendation.customerId) {
      throw new Error("Pedido-alvo inválido para repetição");
    }
    sourceItems = await database
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, sourceOrder.id));
  } else if (recommendation.productIds.length > 0) {
    const products = await database
      .select()
      .from(menuItems)
      .where(inArray(menuItems.id, recommendation.productIds));
    const productById = new Map(products.map((product) => [product.id, product]));
    sourceItems = recommendation.productIds.map((productId, index) => {
      const product = productById.get(productId);
      if (!product || !product.active) {
        throw new Error(`Produto indisponível no cardápio: ${productId}`);
      }
      return {
        id: `source-item-${index}`,
        orderId: "source",
        menuItemId: product.id,
        nameSnapshot: product.name,
        quantity: 1,
        unitPriceCents: product.priceCents,
        customizations: {},
      };
    });
  }

  if (sourceItems.length === 0) {
    throw new Error("A recomendação não contém itens capazes de formar um pedido");
  }

  const timestamp = nowIso();
  const totalCents = sourceItems.reduce(
    (total, item) => total + item.quantity * item.unitPriceCents,
    0,
  );
  const orderRow = {
    id: orderId,
    customerId: recommendation.customerId,
    status: "CONFIRMED",
    channel: input.channel ?? "TELEGRAM",
    externalReference: `recommendation:${recommendation.id}`,
    subtotalCents: totalCents,
    totalCents,
    addressLabel: input.addressLabel ?? sourceOrder?.addressLabel ?? null,
    notes: `Criado a partir da recomendação ${recommendation.id}`,
    placedAt: timestamp,
    createdAt: timestamp,
  };
  const newItems = sourceItems.map((item, index) => ({
    id: `${orderId}-item-${index + 1}`,
    orderId,
    menuItemId: item.menuItemId,
    nameSnapshot: item.nameSnapshot,
    quantity: item.quantity,
    unitPriceCents: item.unitPriceCents,
    customizations: item.customizations,
  }));

  await database.insert(orders).values(orderRow).onConflictDoNothing();
  await insertInChunks(newItems, (chunk) =>
    database.insert(orderItems).values(chunk).onConflictDoNothing(),
  );
  await database
    .update(recommendations)
    .set({ status: "ACCEPTED", resultOrderId: orderId, updatedAt: timestamp })
    .where(eq(recommendations.id, recommendation.id));

  await database
    .insert(events)
    .values([
      {
        id: `event-recommendation-accepted-${recommendation.id}`,
        customerId: recommendation.customerId,
        type: "RECOMMENDATION_ACCEPTED",
        source: input.channel ?? "TELEGRAM",
        externalId: `recommendation-accepted:${recommendation.id}`,
        payload: { recommendationId: recommendation.id, orderId },
        occurredAt: timestamp,
        createdAt: timestamp,
      },
      {
        id: `event-order-confirmed-${recommendation.id}`,
        customerId: recommendation.customerId,
        type: "ORDER_CONFIRMED",
        source: input.channel ?? "TELEGRAM",
        externalId: `order-confirmed:${recommendation.id}`,
        payload: { recommendationId: recommendation.id, orderId, totalCents },
        occurredAt: timestamp,
        createdAt: timestamp,
      },
    ])
    .onConflictDoNothing();
  await recordAuditEvent(
    {
      id: `audit-order-confirmed-${recommendation.id}`,
      action: "RECOMMENDATION_ACCEPTED_AND_ORDER_CONFIRMED",
      actorType: "CUSTOMER",
      actorId: recommendation.customerId,
      entityType: "ORDER",
      entityId: orderId,
      metadata: { recommendationId: recommendation.id, totalCents },
      occurredAt: timestamp,
    },
    database,
  );

  return { ...orderRow, items: newItems };
}
