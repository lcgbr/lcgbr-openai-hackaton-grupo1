import { SchedulingError } from "./errors";

export const SCHEDULING_TIMEZONE = "America/Sao_Paulo";
export const SCHEDULE_MAX_HORIZON_MS = 366 * 24 * 60 * 60 * 1_000;

const RECOMMENDATION_ID_PATTERN = /^[A-Za-z0-9_-]{1,56}$/;
const SCHEDULE_ID_PATTERN = /^schedule-[a-f0-9]{24}$/;

export type CreateSchedulePayload = {
  recommendationId: string;
  scheduledFor: string;
  timezone: typeof SCHEDULING_TIMEZONE;
};

export function parseCreateSchedulePayload(
  payload: unknown,
  now = new Date(),
): CreateSchedulePayload {
  if (!isRecord(payload)) {
    throw new SchedulingError("invalid_payload", "Corpo JSON inválido.", 400);
  }

  const recommendationId = payload.recommendationId;
  if (
    typeof recommendationId !== "string" ||
    !RECOMMENDATION_ID_PATTERN.test(recommendationId)
  ) {
    throw new SchedulingError(
      "invalid_recommendation_id",
      "recommendationId é inválido.",
      400,
    );
  }

  if (payload.timezone !== SCHEDULING_TIMEZONE) {
    throw new SchedulingError(
      "unsupported_timezone",
      `timezone deve ser ${SCHEDULING_TIMEZONE}.`,
      400,
    );
  }

  if (
    typeof payload.scheduledFor !== "string" ||
    payload.scheduledFor.length > 64 ||
    !payload.scheduledFor.endsWith("Z")
  ) {
    throw new SchedulingError(
      "invalid_scheduled_for",
      "scheduledFor deve ser uma data ISO-8601 em UTC.",
      400,
    );
  }
  const scheduledDate = new Date(payload.scheduledFor);
  const scheduledMilliseconds = scheduledDate.getTime();
  if (!Number.isFinite(scheduledMilliseconds)) {
    throw new SchedulingError(
      "invalid_scheduled_for",
      "scheduledFor deve ser uma data ISO-8601 válida.",
      400,
    );
  }
  if (scheduledMilliseconds <= now.getTime()) {
    throw new SchedulingError(
      "schedule_must_be_future",
      "O horário do agendamento deve estar no futuro.",
      400,
    );
  }
  if (scheduledMilliseconds - now.getTime() > SCHEDULE_MAX_HORIZON_MS) {
    throw new SchedulingError(
      "schedule_too_far",
      "O agendamento deve ocorrer nos próximos 366 dias.",
      400,
    );
  }

  return {
    recommendationId,
    scheduledFor: scheduledDate.toISOString(),
    timezone: SCHEDULING_TIMEZONE,
  };
}

export function parseScheduleId(payload: unknown): string {
  if (!isRecord(payload) || typeof payload.scheduleId !== "string") {
    throw new SchedulingError("invalid_schedule_id", "scheduleId é obrigatório.", 400);
  }
  if (!SCHEDULE_ID_PATTERN.test(payload.scheduleId)) {
    throw new SchedulingError("invalid_schedule_id", "scheduleId é inválido.", 400);
  }
  return payload.scheduleId;
}

export function parseDispatchLimit(payload: unknown): number {
  if (payload === undefined || payload === null) return 20;
  if (!isRecord(payload)) {
    throw new SchedulingError("invalid_payload", "Corpo JSON inválido.", 400);
  }
  const limit = payload.limit ?? 20;
  if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new SchedulingError("invalid_limit", "limit deve estar entre 1 e 50.", 400);
  }
  return limit;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
