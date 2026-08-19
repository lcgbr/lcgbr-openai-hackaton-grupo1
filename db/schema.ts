import { sql } from "drizzle-orm";
import {
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

const timestamp = (name: string) =>
  text(name)
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`);

export const customers = sqliteTable(
  "customers",
  {
    id: text("id").primaryKey(),
    displayName: text("display_name").notNull(),
    synthetic: integer("synthetic", { mode: "boolean" }).notNull().default(false),
    createdAt: timestamp("created_at"),
    updatedAt: timestamp("updated_at"),
  },
  (table) => [index("customers_display_name_idx").on(table.displayName)],
);

export const channelIdentities = sqliteTable(
  "channel_identities",
  {
    id: text("id").primaryKey(),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    channel: text("channel").notNull(),
    externalUserId: text("external_user_id").notNull(),
    externalChatId: text("external_chat_id").notNull(),
    username: text("username"),
    linkedAt: timestamp("linked_at"),
  },
  (table) => [
    uniqueIndex("channel_identities_channel_user_uq").on(
      table.channel,
      table.externalUserId,
    ),
    index("channel_identities_customer_idx").on(table.customerId),
    index("channel_identities_chat_idx").on(table.channel, table.externalChatId),
  ],
);

export const events = sqliteTable(
  "events",
  {
    id: text("id").primaryKey(),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    source: text("source").notNull(),
    externalId: text("external_id"),
    payload: text("payload", { mode: "json" })
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    occurredAt: text("occurred_at").notNull(),
    createdAt: timestamp("created_at"),
  },
  (table) => [
    index("events_customer_occurred_idx").on(table.customerId, table.occurredAt),
    index("events_type_occurred_idx").on(table.type, table.occurredAt),
    uniqueIndex("events_source_external_uq").on(table.source, table.externalId),
  ],
);

export const profileFacts = sqliteTable(
  "profile_facts",
  {
    id: text("id").primaryKey(),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    value: text("value", { mode: "json" }).$type<unknown>().notNull(),
    valueText: text("value_text"),
    sourceEventId: text("source_event_id").references(() => events.id, {
      onDelete: "set null",
    }),
    confidence: real("confidence").notNull().default(1),
    explicit: integer("explicit", { mode: "boolean" }).notNull().default(false),
    status: text("status").notNull().default("ACTIVE"),
    recordedAt: timestamp("recorded_at"),
  },
  (table) => [
    index("profile_facts_customer_type_idx").on(table.customerId, table.type),
    index("profile_facts_source_event_idx").on(table.sourceEventId),
  ],
);

export const menuItems = sqliteTable(
  "menu_items",
  {
    id: text("id").primaryKey(),
    sku: text("sku").notNull(),
    name: text("name").notNull(),
    category: text("category").notNull(),
    description: text("description").notNull().default(""),
    tags: text("tags", { mode: "json" }).$type<string[]>().notNull().default([]),
    priceCents: integer("price_cents").notNull(),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    createdAt: timestamp("created_at"),
    updatedAt: timestamp("updated_at"),
  },
  (table) => [
    uniqueIndex("menu_items_sku_uq").on(table.sku),
    index("menu_items_category_active_idx").on(table.category, table.active),
  ],
);

export const orders = sqliteTable(
  "orders",
  {
    id: text("id").primaryKey(),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    status: text("status").notNull(),
    channel: text("channel").notNull(),
    externalReference: text("external_reference"),
    subtotalCents: integer("subtotal_cents").notNull(),
    totalCents: integer("total_cents").notNull(),
    addressLabel: text("address_label"),
    notes: text("notes"),
    placedAt: text("placed_at").notNull(),
    createdAt: timestamp("created_at"),
  },
  (table) => [
    index("orders_customer_placed_idx").on(table.customerId, table.placedAt),
    index("orders_status_placed_idx").on(table.status, table.placedAt),
    uniqueIndex("orders_channel_external_uq").on(
      table.channel,
      table.externalReference,
    ),
  ],
);

export const orderItems = sqliteTable(
  "order_items",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    menuItemId: text("menu_item_id")
      .notNull()
      .references(() => menuItems.id, { onDelete: "restrict" }),
    nameSnapshot: text("name_snapshot").notNull(),
    quantity: integer("quantity").notNull(),
    unitPriceCents: integer("unit_price_cents").notNull(),
    customizations: text("customizations", { mode: "json" })
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
  },
  (table) => [
    index("order_items_order_idx").on(table.orderId),
    index("order_items_menu_item_idx").on(table.menuItemId),
  ],
);

export const engagementSnapshots = sqliteTable(
  "engagement_snapshots",
  {
    id: text("id").primaryKey(),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    score: real("score").notNull(),
    components: text("components", { mode: "json" })
      .$type<Record<string, number>>()
      .notNull(),
    calculatedAt: text("calculated_at").notNull(),
    version: text("version").notNull(),
  },
  (table) => [
    index("engagement_snapshots_customer_date_idx").on(
      table.customerId,
      table.calculatedAt,
    ),
    index("engagement_snapshots_score_idx").on(table.score),
  ],
);

export const nbaRuns = sqliteTable(
  "nba_runs",
  {
    id: text("id").primaryKey(),
    topN: integer("top_n").notNull(),
    model: text("model").notNull(),
    source: text("source").notNull().default("openai"),
    responseId: text("response_id"),
    promptVersion: text("prompt_version").notNull(),
    status: text("status").notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    error: text("error"),
    metadata: text("metadata", { mode: "json" })
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    startedAt: text("started_at").notNull(),
    completedAt: text("completed_at"),
  },
  (table) => [index("nba_runs_started_idx").on(table.startedAt)],
);

export const recommendations = sqliteTable(
  "recommendations",
  {
    id: text("id").primaryKey(),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    nbaRunId: text("nba_run_id")
      .notNull()
      .references(() => nbaRuns.id, { onDelete: "cascade" }),
    actionType: text("action_type").notNull(),
    targetOrderId: text("target_order_id").references(() => orders.id, {
      onDelete: "set null",
    }),
    resultOrderId: text("result_order_id").references(() => orders.id, {
      onDelete: "set null",
    }),
    productIds: text("product_ids", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default([]),
    evidenceEventIds: text("evidence_event_ids", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default([]),
    timing: text("timing").notNull(),
    rationale: text("rationale").notNull(),
    message: text("message"),
    status: text("status").notNull(),
    createdAt: timestamp("created_at"),
    updatedAt: timestamp("updated_at"),
  },
  (table) => [
    index("recommendations_run_idx").on(table.nbaRunId),
    index("recommendations_customer_status_idx").on(table.customerId, table.status),
  ],
);

export const messageSchedules = sqliteTable(
  "message_schedules",
  {
    id: text("id").primaryKey(),
    recommendationId: text("recommendation_id")
      .notNull()
      .references(() => recommendations.id, { onDelete: "restrict" }),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    channel: text("channel").notNull().default("TELEGRAM"),
    scheduledFor: text("scheduled_for").notNull(),
    timezone: text("timezone").notNull().default("America/Sao_Paulo"),
    status: text("status").notNull().default("SCHEDULED"),
    messageSnapshot: text("message_snapshot").notNull(),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    sentMessageId: text("sent_message_id"),
    sentAt: text("sent_at"),
    createdAt: timestamp("created_at"),
    updatedAt: timestamp("updated_at"),
  },
  (table) => [
    index("message_schedules_due_idx").on(table.status, table.scheduledFor),
    index("message_schedules_recommendation_idx").on(table.recommendationId),
    index("message_schedules_customer_idx").on(table.customerId, table.createdAt),
  ],
);

export const auditEvents = sqliteTable(
  "audit_events",
  {
    id: text("id").primaryKey(),
    action: text("action").notNull(),
    actorType: text("actor_type").notNull(),
    actorId: text("actor_id"),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    metadata: text("metadata", { mode: "json" })
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    occurredAt: text("occurred_at").notNull(),
  },
  (table) => [
    index("audit_events_entity_idx").on(table.entityType, table.entityId),
    index("audit_events_occurred_idx").on(table.occurredAt),
  ],
);

export const integrationCursors = sqliteTable("integration_cursors", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at"),
});

export type CustomerRow = typeof customers.$inferSelect;
export type NewCustomerRow = typeof customers.$inferInsert;
export type ChannelIdentityRow = typeof channelIdentities.$inferSelect;
export type ProfileFactRow = typeof profileFacts.$inferSelect;
export type EventRow = typeof events.$inferSelect;
export type MenuItemRow = typeof menuItems.$inferSelect;
export type OrderRow = typeof orders.$inferSelect;
export type OrderItemRow = typeof orderItems.$inferSelect;
export type EngagementSnapshotRow = typeof engagementSnapshots.$inferSelect;
export type NbaRunRow = typeof nbaRuns.$inferSelect;
export type RecommendationRow = typeof recommendations.$inferSelect;
export type MessageScheduleRow = typeof messageSchedules.$inferSelect;
export type AuditEventRow = typeof auditEvents.$inferSelect;
export type IntegrationCursorRow = typeof integrationCursors.$inferSelect;
