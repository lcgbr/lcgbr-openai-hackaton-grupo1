import { SchedulingError } from "./errors";

export async function requireSchedulerAuthorization(request: Request) {
  const expected = process.env.SCHEDULER_SECRET?.trim();
  if (!expected) {
    throw new SchedulingError(
      "scheduler_not_configured",
      "SCHEDULER_SECRET não está configurado.",
      503,
    );
  }

  const authorization = request.headers.get("authorization") ?? "";
  const provided = authorization.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length).trim()
    : request.headers.get("x-scheduler-secret")?.trim();
  if (!provided || !(await secretEqual(provided, expected))) {
    throw new SchedulingError("unauthorized", "Credencial do scheduler inválida.", 401);
  }
}

async function secretEqual(left: string, right: string) {
  const encoder = new TextEncoder();
  const [leftDigest, rightDigest] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(left)),
    crypto.subtle.digest("SHA-256", encoder.encode(right)),
  ]);
  const leftBytes = new Uint8Array(leftDigest);
  const rightBytes = new Uint8Array(rightDigest);
  let difference = leftBytes.length ^ rightBytes.length;
  for (let index = 0; index < leftBytes.length; index += 1) {
    difference |= leftBytes[index] ^ rightBytes[index];
  }
  return difference === 0;
}
