import {
  getTelegramConfig,
  TelegramApiError,
  TelegramBotClient,
} from "@/lib/telegram";

export async function GET() {
  const config = getTelegramConfig();
  const headers = { "cache-control": "no-store" };

  if (!config.botToken) {
    return Response.json(
      {
        ok: false,
        configured: false,
        updateMode: config.updateMode,
        error: "TELEGRAM_BOT_TOKEN is not configured",
      },
      { status: 503, headers },
    );
  }

  try {
    const client = new TelegramBotClient(config.botToken);
    const [bot, webhook] = await Promise.all([
      client.getMe(),
      client.getWebhookInfo(),
    ]);

    return Response.json(
      {
        ok: true,
        configured: true,
        updateMode: config.updateMode,
        bot: {
          id: bot.id,
          username: bot.username,
          displayName: bot.first_name,
        },
        webhook: {
          url: webhook.url || null,
          pendingUpdateCount: webhook.pending_update_count,
          maxConnections: webhook.max_connections,
          allowedUpdates: webhook.allowed_updates,
          lastErrorAt: webhook.last_error_date
            ? new Date(webhook.last_error_date * 1_000).toISOString()
            : null,
          lastErrorMessage: webhook.last_error_message ?? null,
        },
      },
      { headers },
    );
  } catch (error) {
    return Response.json(
      {
        ok: false,
        configured: true,
        updateMode: config.updateMode,
        error: "telegram_status_unavailable",
        detail:
          error instanceof TelegramApiError
            ? error.message
            : "Unexpected Telegram status error",
      },
      { status: 502, headers },
    );
  }
}
