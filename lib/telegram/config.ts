export type TelegramEnvironment = {
  [name: string]: string | undefined;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  TELEGRAM_SETUP_SECRET?: string;
  TELEGRAM_DEMO_CHAT_ID?: string;
  TELEGRAM_UPDATE_MODE?: string;
  TELEGRAM_WEBHOOK_URL?: string;
  APP_BASE_URL?: string;
};

export type TelegramConfig = {
  botToken?: string;
  webhookSecret?: string;
  setupSecret?: string;
  demoChatId?: string;
  updateMode: "polling" | "webhook";
  webhookUrl?: string;
};

function clean(value: string | undefined): string | undefined {
  const normalized = value?.trim();
  return normalized ? normalized : undefined;
}

export function getTelegramConfig(
  environment: TelegramEnvironment = process.env,
): TelegramConfig {
  const explicitWebhookUrl = clean(environment.TELEGRAM_WEBHOOK_URL);
  const appBaseUrl = clean(environment.APP_BASE_URL);
  const updateMode =
    clean(environment.TELEGRAM_UPDATE_MODE)?.toLowerCase() === "webhook"
      ? "webhook"
      : "polling";

  return {
    botToken: clean(environment.TELEGRAM_BOT_TOKEN),
    webhookSecret: clean(environment.TELEGRAM_WEBHOOK_SECRET),
    setupSecret: clean(environment.TELEGRAM_SETUP_SECRET),
    demoChatId: clean(environment.TELEGRAM_DEMO_CHAT_ID),
    updateMode,
    webhookUrl:
      explicitWebhookUrl ??
      (appBaseUrl
        ? new URL("/api/telegram/webhook", appBaseUrl).toString()
        : undefined),
  };
}

export function requireTelegramBotToken(config: TelegramConfig): string {
  if (!config.botToken) {
    throw new Error("TELEGRAM_BOT_TOKEN is not configured");
  }

  return config.botToken;
}
