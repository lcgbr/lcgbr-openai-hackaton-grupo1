import {
  cancelSchedule,
  getSchedules,
  scheduleRecommendation,
  SchedulingError,
  toSchedulingError,
} from "@/lib/scheduling";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return Response.json({ schedules: await getSchedules() });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const payload = await readJson(request);
    const schedule = await scheduleRecommendation(payload);
    return Response.json({ schedule }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const payload = await readJson(request);
    const schedule = await cancelSchedule(payload);
    return Response.json({ schedule });
  } catch (error) {
    return errorResponse(error);
  }
}

async function readJson(request: Request) {
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > 8_192) {
    throw new SchedulingError("payload_too_large", "Corpo JSON muito grande.", 413);
  }
  try {
    return await request.json();
  } catch {
    throw new SchedulingError("invalid_payload", "Corpo JSON inválido.", 400);
  }
}

function errorResponse(error: unknown) {
  const schedulingError = toSchedulingError(error);
  if (schedulingError.status >= 500) {
    console.error("Scheduling API failure", error);
  }
  return Response.json(
    { error: schedulingError.message, code: schedulingError.code },
    { status: schedulingError.status },
  );
}
