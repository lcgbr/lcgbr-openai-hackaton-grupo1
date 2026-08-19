import {
  ensureDemoSeeded,
  getIntegrationCursor,
  setIntegrationCursor,
} from "@/lib/data/d1-repository";
import { requireSchedulerAuthorization } from "@/lib/scheduling";
import {
  getTelegramConfig,
  getTelegramRuntime,
  pollTelegramUpdates,
  TelegramApiError,
  TelegramBotClient,
} from "@/lib/telegram";

export const dynamic = "force-dynamic";

const TELEGRAM_CURSOR_KEY = "telegram:get-updates";

export async function POST(request: Request) {
  try {
    await requireSchedulerAuthorization(request);
  } catch {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  const config = getTelegramConfig();
  if (config.updateMode !== "polling") {
    return Response.json(
      { ok: false, error: "telegram_webhook_mode" },
      { status: 409 },
    );
  }
  if (!config.botToken) {
    return Response.json({
      ok: true,
      configured: false,
      processed: 0,
      lastUpdateId: null,
    });
  }

  try {
    await ensureDemoSeeded();
    const runtime = getTelegramRuntime();
    const client = new TelegramBotClient(config.botToken);
    const result = await pollTelegramUpdates({
      client,
      application: runtime.application,
      cursor: {
        async get() {
          const value = await getIntegrationCursor(TELEGRAM_CURSOR_KEY);
          if (value === undefined) return undefined;
          const parsed = Number(value);
          return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : undefined;
        },
        async set(updateId) {
          await setIntegrationCursor(TELEGRAM_CURSOR_KEY, String(updateId));
        },
      },
    });

    return Response.json({ ok: true, configured: true, ...result });
  } catch (error) {
    console.error("Telegram polling failed", error);
    return Response.json(
      {
        ok: false,
        configured: true,
        error:
          error instanceof TelegramApiError
            ? "telegram_polling_failed"
            : "telegram_polling_processing_failed",
      },
      { status: 502 },
    );
  }
}
