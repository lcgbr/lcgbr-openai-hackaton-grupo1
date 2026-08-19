import {
  claimDueMessageSchedules,
  getCanonicalScheduleDelivery,
  getLiveTelegramChatIdForCustomer,
  markMessageScheduleFailed,
  markMessageScheduleSent,
} from "@/lib/data/d1-repository";
import {
  getTelegramConfig,
  TelegramApiError,
  TelegramBotClient,
} from "@/lib/telegram";

export interface DispatchResult {
  scheduleId: string;
  status: "SENT" | "FAILED";
  simulated: boolean;
  messageId?: string;
  error?: string;
}

export async function dispatchDueSchedules(input: {
  asOf?: Date;
  limit?: number;
} = {}) {
  const asOf = input.asOf ?? new Date();
  const limit = input.limit ?? 20;
  const claimed = await claimDueMessageSchedules(asOf.toISOString(), limit);
  const results: DispatchResult[] = [];

  // Sequential sends keep the MVP below Telegram rate limits and make audit
  // ordering deterministic. The compare-and-set claim still protects against
  // concurrently running dispatch requests.
  for (const schedule of claimed) {
    results.push(await dispatchClaimedSchedule(schedule.id));
  }

  return {
    asOf: asOf.toISOString(),
    claimed: claimed.length,
    sent: results.filter((result) => result.status === "SENT").length,
    failed: results.filter((result) => result.status === "FAILED").length,
    simulated: results.filter((result) => result.simulated).length,
    results,
  };
}

async function dispatchClaimedSchedule(scheduleId: string): Promise<DispatchResult> {
  try {
    const delivery = await getCanonicalScheduleDelivery(scheduleId);
    const config = getTelegramConfig();
    const linkedChatId = await getLiveTelegramChatIdForCustomer(delivery.customerId);
    const chatId = linkedChatId ?? config.demoChatId;

    if (!config.botToken || !chatId) {
      const messageId = `simulated:${scheduleId}`;
      await markMessageScheduleSent(scheduleId, {
        sentMessageId: messageId,
        simulated: true,
      });
      return { scheduleId, status: "SENT", simulated: true, messageId };
    }

    const client = new TelegramBotClient(config.botToken);
    const sent = await client.sendMessage({
      chat_id: chatId,
      text: delivery.message,
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: "Confirmar pedido",
              callback_data: `confirm:${delivery.recommendationId}`,
            },
          ],
          [
            {
              text: "Quero alterar",
              callback_data: `alter:${delivery.recommendationId}`,
            },
            {
              text: "Hoje não",
              callback_data: `decline:${delivery.recommendationId}`,
            },
          ],
        ],
      },
    });
    const messageId = String(sent.message_id);
    await markMessageScheduleSent(scheduleId, {
      sentMessageId: messageId,
      simulated: false,
    });
    return { scheduleId, status: "SENT", simulated: false, messageId };
  } catch (error) {
    const publicError = deliveryErrorCode(error);
    try {
      await markMessageScheduleFailed(scheduleId, publicError);
    } catch (persistenceError) {
      console.error("Could not persist schedule delivery failure", persistenceError);
    }
    return {
      scheduleId,
      status: "FAILED",
      simulated: false,
      error: publicError,
    };
  }
}

function deliveryErrorCode(error: unknown) {
  if (error instanceof TelegramApiError) {
    return `telegram_delivery_failed:${error.telegramErrorCode ?? error.status}`;
  }
  console.error("Unexpected scheduled delivery error", error);
  return "scheduled_delivery_failed";
}
