import type {
  CustomerEvent,
  CustomerOrder,
  EngagementComponents,
  EngagementInput,
  EngagementSnapshot,
  RankedCustomer,
} from "./types";

export const ENGAGEMENT_SCORE_VERSION = "engagement-v1";

export const ENGAGEMENT_WEIGHTS = {
  recency: 0.3,
  frequency: 0.25,
  regularity: 0.2,
  interaction: 0.15,
  value: 0.1,
} as const satisfies Record<keyof EngagementComponents, number>;

const DAY_MS = 86_400_000;

function clamp(value: number, min = 0, max = 100) {
  return Math.min(max, Math.max(min, value));
}

function round(value: number, digits = 1) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function parseTime(value: string) {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) {
    throw new Error(`Data ISO inválida: ${value}`);
  }
  return time;
}

function daysBetween(older: string, newer: string) {
  return Math.max(0, (parseTime(newer) - parseTime(older)) / DAY_MS);
}

function scoreRecency(lastActivityAt: string | undefined, asOf: string) {
  if (!lastActivityAt) return 0;
  const days = daysBetween(lastActivityAt, asOf);
  if (days <= 7) return 100;
  if (days <= 14) return 85;
  if (days <= 30) return 65;
  if (days <= 60) return 40;
  if (days <= 90) return 20;
  return 5;
}

function scoreFrequency(orders: readonly CustomerOrder[], asOf: string) {
  const asOfTime = parseTime(asOf);
  const start = asOfTime - 90 * DAY_MS;
  const completed = orders.filter((order) => {
    const placedAt = parseTime(order.placedAt);
    return order.status !== "CANCELLED" && placedAt >= start && placedAt <= asOfTime;
  }).length;
  return clamp((completed / 8) * 100);
}

function scoreRegularity(orders: readonly CustomerOrder[]) {
  const dates = orders
    .filter((order) => order.status !== "CANCELLED")
    .map((order) => parseTime(order.placedAt))
    .sort((a, b) => a - b);

  if (dates.length < 2) return dates.length === 1 ? 10 : 0;

  const weekdays = dates.map((date) => new Date(date).getUTCDay());
  const weekdayCounts = weekdays.reduce<Map<number, number>>(
    (counts, weekday) => counts.set(weekday, (counts.get(weekday) ?? 0) + 1),
    new Map(),
  );
  const weekdayConcentration = Math.max(...weekdayCounts.values()) / dates.length;

  const intervals = dates.slice(1).map((date, index) => (date - dates[index]) / DAY_MS);
  const mean = intervals.reduce((sum, interval) => sum + interval, 0) / intervals.length;
  const meanAbsoluteDeviation =
    intervals.reduce((sum, interval) => sum + Math.abs(interval - mean), 0) /
    intervals.length;
  const intervalConsistency = mean === 0 ? 0 : clamp(100 - (meanAbsoluteDeviation / mean) * 150);

  return clamp(weekdayConcentration * 60 + intervalConsistency * 0.4);
}

function scoreInteraction(events: readonly CustomerEvent[], asOf: string) {
  const asOfTime = parseTime(asOf);
  const start = asOfTime - 60 * DAY_MS;
  const recent = events.filter((event) => {
    const occurredAt = parseTime(event.occurredAt);
    return occurredAt >= start && occurredAt <= asOfTime;
  });
  const inbound = recent.filter((event) => event.type === "MESSAGE_INBOUND").length;
  const recommendationResponses = recent.filter(
    (event) =>
      event.type === "RECOMMENDATION_ACCEPTED" ||
      event.type === "RECOMMENDATION_DECLINED",
  ).length;

  return clamp(inbound * 16 + recommendationResponses * 18);
}

function scoreValue(orders: readonly CustomerOrder[], asOf: string) {
  const asOfTime = parseTime(asOf);
  const start = asOfTime - 90 * DAY_MS;
  const totalCents = orders
    .filter((order) => {
      const placedAt = parseTime(order.placedAt);
      return order.status !== "CANCELLED" && placedAt >= start && placedAt <= asOfTime;
    })
    .reduce((sum, order) => sum + order.totalCents, 0);
  return clamp((totalCents / 60_000) * 100);
}

export function findLastActivityAt(
  orders: readonly CustomerOrder[],
  events: readonly CustomerEvent[],
) {
  const timestamps = [
    ...orders.map((order) => order.placedAt),
    ...events.map((event) => event.occurredAt),
  ];
  return timestamps.sort((a, b) => parseTime(b) - parseTime(a))[0];
}

export function calculateEngagementComponents({
  orders,
  events,
  asOf,
}: EngagementInput): EngagementComponents {
  const lastActivityAt = findLastActivityAt(orders, events);
  return {
    recency: round(scoreRecency(lastActivityAt, asOf)),
    frequency: round(scoreFrequency(orders, asOf)),
    regularity: round(scoreRegularity(orders)),
    interaction: round(scoreInteraction(events, asOf)),
    value: round(scoreValue(orders, asOf)),
  };
}

export function calculateEngagementScore(input: EngagementInput) {
  const components = calculateEngagementComponents(input);
  const score = (Object.keys(ENGAGEMENT_WEIGHTS) as (keyof EngagementComponents)[])
    .reduce(
      (total, component) => total + components[component] * ENGAGEMENT_WEIGHTS[component],
      0,
    );

  return {
    score: round(score),
    components,
    lastActivityAt: findLastActivityAt(input.orders, input.events),
  };
}

export function createEngagementSnapshot(input: EngagementInput): EngagementSnapshot {
  const result = calculateEngagementScore(input);
  return {
    id: `eng-${input.customerId}-${input.asOf.slice(0, 10)}`,
    customerId: input.customerId,
    score: result.score,
    components: result.components,
    calculatedAt: input.asOf,
    version: ENGAGEMENT_SCORE_VERSION,
  };
}

export function rankEngagementSnapshots(
  snapshots: readonly EngagementSnapshot[],
  activityByCustomer: Readonly<Record<string, string | undefined>> = {},
): RankedCustomer[] {
  return [...snapshots]
    .sort((left, right) => {
      if (right.score !== left.score) return right.score - left.score;
      const rightActivity = activityByCustomer[right.customerId]
        ? parseTime(activityByCustomer[right.customerId]!)
        : 0;
      const leftActivity = activityByCustomer[left.customerId]
        ? parseTime(activityByCustomer[left.customerId]!)
        : 0;
      if (rightActivity !== leftActivity) return rightActivity - leftActivity;
      return left.customerId.localeCompare(right.customerId);
    })
    .map((snapshot, index) => ({
      ...snapshot,
      rank: index + 1,
      lastActivityAt: activityByCustomer[snapshot.customerId],
    }));
}

export function selectTopEngagedCustomers(
  snapshots: readonly EngagementSnapshot[],
  topN: number,
  activityByCustomer: Readonly<Record<string, string | undefined>> = {},
) {
  if (!Number.isInteger(topN) || topN < 1) {
    throw new Error("topN deve ser um inteiro maior que zero");
  }
  return rankEngagementSnapshots(snapshots, activityByCustomer).slice(0, topN);
}

export const ENGAGEMENT_COMPONENT_LABELS: Record<keyof EngagementComponents, string> = {
  recency: "Recência",
  frequency: "Frequência",
  regularity: "Regularidade",
  interaction: "Interação",
  value: "Valor histórico",
};
