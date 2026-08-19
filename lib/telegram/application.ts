import type { TelegramBotClient } from "./client";
import type {
  TelegramCallbackQuery,
  TelegramChatId,
  TelegramInlineKeyboardMarkup,
  TelegramMessage,
  TelegramParseMode,
  TelegramUpdate,
} from "./types";

export type TelegramReply = {
  text: string;
  chatId?: TelegramChatId;
  parseMode?: TelegramParseMode;
  replyMarkup?: TelegramInlineKeyboardMarkup;
  disableWebPagePreview?: boolean;
};

export type TelegramHandlerResult = {
  replies?: TelegramReply[];
};

export type TelegramCallbackHandlerResult = TelegramHandlerResult & {
  answer?: {
    text?: string;
    showAlert?: boolean;
    cacheTime?: number;
  };
};

export type TelegramMessageContext = {
  update: TelegramUpdate;
  message: TelegramMessage;
  client: TelegramBotClient;
};

export type TelegramStartContext = TelegramMessageContext & {
  deepLink?: string;
  demoCustomerKey?: "herman";
};

export type TelegramCallbackContext = {
  update: TelegramUpdate;
  callbackQuery: TelegramCallbackQuery;
  client: TelegramBotClient;
};

/**
 * Application boundary for profile linking, event persistence and domain actions.
 * A database-backed implementation can replace these handlers without changing
 * either the Telegram transport or its API routes.
 */
export interface TelegramApplication {
  onStart?(context: TelegramStartContext): Promise<TelegramHandlerResult | void>;
  onText?(context: TelegramMessageContext): Promise<TelegramHandlerResult | void>;
  onCallbackQuery?(
    context: TelegramCallbackContext,
  ): Promise<TelegramCallbackHandlerResult | void>;
}

/**
 * Idempotency boundary. Production implementations should persist update IDs in
 * the same durable store used by the application. `release` allows a failed
 * delivery to be retried by Telegram.
 */
export interface TelegramIdempotencyStore {
  claim(updateId: number): Promise<boolean>;
  complete?(updateId: number): Promise<void>;
  release?(updateId: number): Promise<void>;
}

export class InMemoryTelegramIdempotencyStore
  implements TelegramIdempotencyStore
{
  private readonly claimedAt = new Map<number, number>();

  constructor(
    private readonly ttlMilliseconds = 24 * 60 * 60 * 1_000,
    private readonly maximumEntries = 10_000,
  ) {}

  async claim(updateId: number): Promise<boolean> {
    this.prune();
    if (this.claimedAt.has(updateId)) return false;

    this.claimedAt.set(updateId, Date.now());
    return true;
  }

  async release(updateId: number): Promise<void> {
    this.claimedAt.delete(updateId);
  }

  private prune() {
    const expiresBefore = Date.now() - this.ttlMilliseconds;
    for (const [updateId, claimedAt] of this.claimedAt) {
      if (claimedAt < expiresBefore) this.claimedAt.delete(updateId);
    }

    while (this.claimedAt.size > this.maximumEntries) {
      const oldestUpdateId = this.claimedAt.keys().next().value;
      if (oldestUpdateId === undefined) break;
      this.claimedAt.delete(oldestUpdateId);
    }
  }
}

export function createDefaultTelegramApplication(): TelegramApplication {
  return {
    async onStart({ demoCustomerKey }) {
      if (demoCustomerKey === "herman") {
        return {
          replies: [
            {
              text: "Olá! Recebi seu convite para a demonstração do Herman. A Memória de Balcão está pronta para vincular este chat ao perfil da demo.",
            },
          ],
        };
      }

      return {
        replies: [
          {
            text: "Olá! Eu sou a Memória de Balcão. Envie uma mensagem para começar seu atendimento.",
          },
        ],
      };
    },

    async onText() {
      return {
        replies: [
          {
            text: "Mensagem recebida. O atendimento inteligente será conectado a este canal.",
          },
        ],
      };
    },

    async onCallbackQuery() {
      return { answer: { text: "Ação recebida." } };
    },
  };
}
