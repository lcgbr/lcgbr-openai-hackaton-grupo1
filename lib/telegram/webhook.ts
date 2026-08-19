import type { TelegramBotClient } from "./client";
import type {
  TelegramApplication,
  TelegramCallbackHandlerResult,
  TelegramHandlerResult,
  TelegramIdempotencyStore,
} from "./application";
import type { TelegramUpdate } from "./types";

export type TelegramWebhookDependencies = {
  client: TelegramBotClient;
  application: TelegramApplication;
  idempotency: TelegramIdempotencyStore;
  webhookSecret?: string;
};

export async function handleTelegramWebhookRequest(
  request: Request,
  dependencies: TelegramWebhookDependencies,
): Promise<Response> {
  if (
    dependencies.webhookSecret &&
    request.headers.get("x-telegram-bot-api-secret-token") !==
      dependencies.webhookSecret
  ) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }

  if (!isTelegramUpdate(payload)) {
    return Response.json({ ok: false, error: "invalid_update" }, { status: 400 });
  }

  const claimed = await dependencies.idempotency.claim(payload.update_id);
  if (!claimed) {
    return Response.json({ ok: true, duplicate: true });
  }

  try {
    await dispatchTelegramUpdate(payload, dependencies);
    await dependencies.idempotency.complete?.(payload.update_id);
    return Response.json({ ok: true });
  } catch (error) {
    await dependencies.idempotency.release?.(payload.update_id);
    console.error("Telegram webhook processing failed", error);
    return Response.json(
      { ok: false, error: "update_processing_failed" },
      { status: 500 },
    );
  }
}

export async function dispatchTelegramUpdate(
  update: TelegramUpdate,
  dependencies: Omit<TelegramWebhookDependencies, "webhookSecret">,
): Promise<void> {
  if (update.callback_query) {
    const callbackQuery = update.callback_query;
    let result: TelegramCallbackHandlerResult | void;

    try {
      result = await dependencies.application.onCallbackQuery?.({
        update,
        callbackQuery,
        client: dependencies.client,
      });

      await dependencies.client.answerCallbackQuery({
        callback_query_id: callbackQuery.id,
        text: result?.answer?.text,
        show_alert: result?.answer?.showAlert,
        cache_time: result?.answer?.cacheTime,
      });
    } catch (error) {
      try {
        await dependencies.client.answerCallbackQuery({
          callback_query_id: callbackQuery.id,
          text: "Não foi possível concluir esta ação. Tente novamente.",
          show_alert: true,
        });
      } catch (answerError) {
        console.error("Could not answer Telegram callback query", answerError);
      }
      throw error;
    }

    await sendReplies(
      result,
      callbackQuery.message?.chat.id,
      dependencies.client,
    );
    return;
  }

  if (!update.message) return;

  const message = update.message;
  const startDeepLink = parseStartDeepLink(message.text);
  const result =
    startDeepLink.matched && dependencies.application.onStart
      ? await dependencies.application.onStart({
          update,
          message,
          client: dependencies.client,
          deepLink: startDeepLink.payload,
          demoCustomerKey:
            startDeepLink.payload === "demo_herman" ? "herman" : undefined,
        })
      : message.text && dependencies.application.onText
        ? await dependencies.application.onText({
            update,
            message,
            client: dependencies.client,
          })
        : undefined;

  await sendReplies(result, message.chat.id, dependencies.client);
}

async function sendReplies(
  result: TelegramHandlerResult | void,
  defaultChatId: number | undefined,
  client: TelegramBotClient,
) {
  for (const reply of result?.replies ?? []) {
    const chatId = reply.chatId ?? defaultChatId;
    if (chatId === undefined) {
      throw new Error("A Telegram reply has no destination chat");
    }

    await client.sendMessage({
      chat_id: chatId,
      text: reply.text,
      parse_mode: reply.parseMode,
      reply_markup: reply.replyMarkup,
      disable_web_page_preview: reply.disableWebPagePreview,
    });
  }
}

function parseStartDeepLink(text: string | undefined): {
  matched: boolean;
  payload?: string;
} {
  if (!text) return { matched: false };

  const match = text.trim().match(/^\/start(?:@[A-Za-z0-9_]+)?(?:\s+([^\s]+))?$/i);
  return match
    ? { matched: true, payload: match[1] }
    : { matched: false };
}

function isTelegramUpdate(value: unknown): value is TelegramUpdate {
  if (!value || typeof value !== "object") return false;
  const updateId = (value as Record<string, unknown>).update_id;
  return typeof updateId === "number" && Number.isInteger(updateId);
}
