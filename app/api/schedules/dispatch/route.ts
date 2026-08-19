import {
  dispatchDueSchedules,
  parseDispatchLimit,
  requireSchedulerAuthorization,
  SchedulingError,
  toSchedulingError,
} from "@/lib/scheduling";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    await requireSchedulerAuthorization(request);
    const payload = await readOptionalJson(request);
    const result = await dispatchDueSchedules({
      limit: parseDispatchLimit(payload),
    });
    return Response.json({ ok: true, ...result });
  } catch (error) {
    const schedulingError = toSchedulingError(error);
    if (schedulingError.status >= 500) {
      console.error("Schedule dispatcher failure", error);
    }
    return Response.json(
      {
        ok: false,
        error: schedulingError.message,
        code: schedulingError.code,
      },
      { status: schedulingError.status },
    );
  }
}

async function readOptionalJson(request: Request) {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader === null || contentLengthHeader === "0") return undefined;
  const contentLength = Number(contentLengthHeader);
  if (Number.isFinite(contentLength) && contentLength > 8_192) {
    throw new SchedulingError("payload_too_large", "Corpo JSON muito grande.", 413);
  }
  try {
    return await request.json();
  } catch {
    throw new SchedulingError("invalid_payload", "Corpo JSON inválido.", 400);
  }
}
