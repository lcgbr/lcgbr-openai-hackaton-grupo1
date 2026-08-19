import type {
  TelegramAnswerCallbackQueryParams,
  TelegramApiResponse,
  TelegramSendMessageParams,
  TelegramUpdate,
  TelegramUser,
  TelegramWebhookInfo,
} from "./types";

const DEFAULT_API_BASE_URL = "https://api.telegram.org";

export class TelegramApiError extends Error {
  constructor(
    public readonly method: string,
    public readonly status: number,
    public readonly telegramErrorCode?: number,
    description = "Telegram Bot API request failed",
  ) {
    super(description);
    this.name = "TelegramApiError";
  }
}

export class TelegramBotClient {
  constructor(
    private readonly botToken: string,
    private readonly fetchImplementation: typeof fetch = fetch,
    private readonly apiBaseUrl = DEFAULT_API_BASE_URL,
  ) {}

  async getMe(): Promise<TelegramUser> {
    return this.call<TelegramUser>("getMe");
  }

  async getWebhookInfo(): Promise<TelegramWebhookInfo> {
    return this.call<TelegramWebhookInfo>("getWebhookInfo");
  }

  async sendMessage(params: TelegramSendMessageParams) {
    return this.call<TelegramMessageResult>("sendMessage", params);
  }

  async getUpdates(params: {
    offset?: number;
    limit?: number;
    timeout?: number;
    allowed_updates?: Array<"message" | "callback_query">;
  } = {}): Promise<TelegramUpdate[]> {
    return this.call<TelegramUpdate[]>("getUpdates", params);
  }

  async answerCallbackQuery(params: TelegramAnswerCallbackQueryParams) {
    return this.call<true>("answerCallbackQuery", params);
  }

  async setWebhook(params: {
    url: string;
    secret_token?: string;
    drop_pending_updates?: boolean;
    allowed_updates?: Array<"message" | "callback_query">;
    max_connections?: number;
  }) {
    return this.call<true>("setWebhook", params);
  }

  async deleteWebhook(dropPendingUpdates = false) {
    return this.call<true>("deleteWebhook", {
      drop_pending_updates: dropPendingUpdates,
    });
  }

  private async call<T>(
    method: string,
    payload: Record<string, unknown> = {},
  ): Promise<T> {
    const response = await this.fetchImplementation(
      `${this.apiBaseUrl}/bot${this.botToken}/${method}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      },
    );

    let body: TelegramApiResponse<T>;
    try {
      body = (await response.json()) as TelegramApiResponse<T>;
    } catch {
      throw new TelegramApiError(method, response.status);
    }

    if (!response.ok || !body.ok || body.result === undefined) {
      throw new TelegramApiError(
        method,
        response.status,
        body.error_code,
        body.description,
      );
    }

    return body.result;
  }
}

type TelegramMessageResult = {
  message_id: number;
  date: number;
  text?: string;
  chat: { id: number; type: string };
};
