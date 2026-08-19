export class SchedulingError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "SchedulingError";
  }
}

export function toSchedulingError(error: unknown): SchedulingError {
  if (error instanceof SchedulingError) return error;
  if (error instanceof Error) {
    if (error.message.startsWith("Recomendação inexistente:")) {
      return new SchedulingError("recommendation_not_found", error.message, 404);
    }
    if (
      error.message.includes("NO_ACTION") ||
      error.message.includes("mensagem canônica")
    ) {
      return new SchedulingError("recommendation_not_schedulable", error.message, 409);
    }
    if (error.message.includes("não cancelável")) {
      return new SchedulingError("schedule_not_cancellable", error.message, 409);
    }
  }
  return new SchedulingError(
    "scheduling_unavailable",
    "O serviço de agendamento está temporariamente indisponível.",
    503,
  );
}
