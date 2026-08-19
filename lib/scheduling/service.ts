import {
  cancelMessageSchedule,
  createMessageSchedule,
  listMessageSchedules,
} from "@/lib/data/d1-repository";
import { toSchedulingError } from "./errors";
import {
  parseCreateSchedulePayload,
  parseScheduleId,
} from "./validation";

export async function scheduleRecommendation(payload: unknown, now = new Date()) {
  const input = parseCreateSchedulePayload(payload, now);
  try {
    return await createMessageSchedule({
      id: await stableScheduleId(input.recommendationId, input.scheduledFor),
      ...input,
    });
  } catch (error) {
    throw toSchedulingError(error);
  }
}

export async function getSchedules(limit = 100) {
  try {
    return await listMessageSchedules(limit);
  } catch (error) {
    throw toSchedulingError(error);
  }
}

export async function cancelSchedule(payload: unknown) {
  const scheduleId = parseScheduleId(payload);
  try {
    return await cancelMessageSchedule(scheduleId);
  } catch (error) {
    throw toSchedulingError(error);
  }
}

async function stableScheduleId(recommendationId: string, scheduledFor: string) {
  const source = new TextEncoder().encode(`${recommendationId}\n${scheduledFor}`);
  const digest = await crypto.subtle.digest("SHA-256", source);
  const fingerprint = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return `schedule-${fingerprint.slice(0, 24)}`;
}
