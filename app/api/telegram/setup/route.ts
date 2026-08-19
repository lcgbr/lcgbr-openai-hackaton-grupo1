import {
  getTelegramConfig,
  TelegramApiError,
  TelegramBotClient,
} from "@/lib/telegram";

type SetupPayload = {
  mode?: "polling" | "webhook";
  url?: string;
  dropPendingUpdates?: boolean;
  maxConnections?: number;
};

export async function POST(request: Request) {
  const config = getTelegramConfig();
  const unauthorized = authorizeSetup(request, config.setupSecret);
  if (unauthorized) return unauthorized;

  if (!config.botToken) {
    return configurationError("TELEGRAM_BOT_TOKEN is not configured");
  }

  let payload: SetupPayload;
  try {
    payload = (await request.json()) as SetupPayload;
  } catch {
    payload = {};
  }

  const mode = payload.mode ?? config.updateMode;
  if (mode === "polling") {
    try {
      const client = new TelegramBotClient(config.botToken);
      await client.deleteWebhook(payload.dropPendingUpdates ?? false);
      return Response.json({ ok: true, mode: "polling", webhookUrl: null });
    } catch (error) {
      return telegramSetupError(error);
    }
  }

  if (!config.webhookSecret) {
    return configurationError(
      "TELEGRAM_WEBHOOK_SECRET is required when mode is webhook",
    );
  }

  const webhookUrl = payload.url?.trim() || config.webhookUrl;
  if (!webhookUrl || !isHttpsUrl(webhookUrl)) {
    return Response.json(
      {
        ok: false,
        error:
          "Provide an HTTPS url or configure TELEGRAM_WEBHOOK_URL/APP_BASE_URL",
      },
      { status: 400 },
    );
  }

  if (
    payload.maxConnections !== undefined &&
    (!Number.isInteger(payload.maxConnections) ||
      payload.maxConnections < 1 ||
      payload.maxConnections > 100)
  ) {
    return Response.json(
      { ok: false, error: "maxConnections must be an integer from 1 to 100" },
      { status: 400 },
    );
  }

  try {
    const client = new TelegramBotClient(config.botToken);
    await client.setWebhook({
      url: webhookUrl,
      secret_token: config.webhookSecret,
      drop_pending_updates: payload.dropPendingUpdates,
      max_connections: payload.maxConnections,
      allowed_updates: ["message", "callback_query"],
    });

    return Response.json({ ok: true, mode: "webhook", webhookUrl });
  } catch (error) {
    return telegramSetupError(error);
  }
}

export async function DELETE(request: Request) {
  const config = getTelegramConfig();
  const unauthorized = authorizeSetup(request, config.setupSecret);
  if (unauthorized) return unauthorized;

  if (!config.botToken) {
    return configurationError("TELEGRAM_BOT_TOKEN is not configured");
  }

  const dropPendingUpdates =
    new URL(request.url).searchParams.get("dropPendingUpdates") === "true";

  try {
    const client = new TelegramBotClient(config.botToken);
    await client.deleteWebhook(dropPendingUpdates);
    return Response.json({ ok: true });
  } catch (error) {
    return telegramSetupError(error);
  }
}

function authorizeSetup(
  request: Request,
  expectedSecret: string | undefined,
): Response | undefined {
  if (!expectedSecret) {
    return configurationError(
      "TELEGRAM_SETUP_SECRET must be configured to enable this endpoint",
    );
  }

  const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const provided =
    request.headers.get("x-telegram-setup-secret") ?? bearer ?? undefined;

  if (provided !== expectedSecret) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function configurationError(message: string) {
  return Response.json(
    { ok: false, error: "telegram_not_configured", detail: message },
    { status: 503 },
  );
}

function telegramSetupError(error: unknown) {
  return Response.json(
    {
      ok: false,
      error: "telegram_setup_failed",
      detail:
        error instanceof TelegramApiError
          ? error.message
          : "Unexpected Telegram setup error",
    },
    { status: 502 },
  );
}
