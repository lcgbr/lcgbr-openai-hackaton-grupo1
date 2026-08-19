import {
  getTelegramConfig,
  getTelegramRuntime,
  handleTelegramWebhookRequest,
  TelegramBotClient,
} from "@/lib/telegram";

export async function POST(request: Request) {
  const config = getTelegramConfig();
  if (!config.botToken) {
    return Response.json(
      { ok: false, error: "telegram_not_configured" },
      { status: 503 },
    );
  }
  if (config.updateMode !== "webhook") {
    return Response.json(
      { ok: false, error: "telegram_polling_mode" },
      { status: 409 },
    );
  }
  if (!config.webhookSecret) {
    return Response.json(
      { ok: false, error: "telegram_webhook_secret_not_configured" },
      { status: 503 },
    );
  }

  const runtime = getTelegramRuntime();
  return handleTelegramWebhookRequest(request, {
    client: new TelegramBotClient(config.botToken),
    application: runtime.application,
    idempotency: runtime.idempotency,
    webhookSecret: config.webhookSecret,
  });
}
