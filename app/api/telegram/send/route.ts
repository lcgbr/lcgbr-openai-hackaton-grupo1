import {
  getTelegramConfig,
  TelegramApiError,
  TelegramBotClient,
} from "@/lib/telegram";

const RECOMMENDATION_ID_PATTERN = /^[A-Za-z0-9_-]{1,56}$/;

type RecommendationReference = {
  id: string;
};

export async function POST(request: Request) {
  const recommendation = await readRecommendationReference(request);
  if (!recommendation) {
    return Response.json(
      { delivered: false, simulated: false, error: "invalid_recommendation" },
      { status: 400 },
    );
  }

  const config = getTelegramConfig();
  let delivery: Awaited<ReturnType<typeof loadCanonicalDelivery>>;
  try {
    delivery = await loadCanonicalDelivery(recommendation.id);
  } catch (error) {
    console.error("Could not load canonical Telegram recommendation", error);
    return Response.json(
      { delivered: false, simulated: false, error: "recommendation_unavailable" },
      { status: 409 },
    );
  }
  const chatId = delivery.linkedChatId ?? config.demoChatId;
  if (!config.botToken || !chatId) {
    return Response.json({
      delivered: false,
      simulated: true,
      persistedApproval: true,
    });
  }

  try {
    const client = new TelegramBotClient(config.botToken);
    const sentMessage = await client.sendMessage({
      chat_id: chatId,
      text: delivery.message,
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: "Confirmar pedido",
              callback_data: `confirm:${recommendation.id}`,
            },
          ],
          [
            {
              text: "Quero alterar",
              callback_data: `alter:${recommendation.id}`,
            },
            {
              text: "Hoje não",
              callback_data: `decline:${recommendation.id}`,
            },
          ],
        ],
      },
    });
    if (!delivery.linkedChatId && config.demoChatId) {
      await persistFallbackChatLink(
        delivery.customerId,
        config.demoChatId,
      );
    }

    return Response.json({
      delivered: true,
      simulated: false,
      messageId: sentMessage.message_id,
      persistedApproval: true,
    });
  } catch (error) {
    console.error("Could not deliver Telegram recommendation", error);
    return Response.json(
      {
        delivered: false,
        simulated: false,
        error:
          error instanceof TelegramApiError
            ? "telegram_delivery_failed"
            : "unexpected_delivery_error",
      },
      { status: 502 },
    );
  }
}

async function persistFallbackChatLink(customerId: string, chatId: string) {
  try {
    const { linkLiveTelegramIdentity } = await import(
      "@/lib/data/d1-repository"
    );
    await linkLiveTelegramIdentity({
      customerId,
      externalUserId: chatId,
      externalChatId: chatId,
    });
  } catch (error) {
    // Delivery already succeeded; a temporary persistence failure must not
    // report the Telegram message as failed.
    console.warn("Could not persist fallback Telegram chat link", error);
  }
}

async function loadCanonicalDelivery(recommendationId: string) {
  const {
    approveRecommendation,
    ensureDemoSeeded,
    getCanonicalRecommendationDelivery,
    getLiveTelegramChatIdForCustomer,
  } = await import("@/lib/data/d1-repository");
  await ensureDemoSeeded();
  const delivery = await getCanonicalRecommendationDelivery(recommendationId);
  await approveRecommendation(recommendationId);
  return {
    ...delivery,
    linkedChatId: await getLiveTelegramChatIdForCustomer(delivery.customerId),
  };
}

async function readRecommendationReference(
  request: Request,
): Promise<RecommendationReference | undefined> {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return undefined;
  }

  if (!isRecord(payload) || !isRecord(payload.recommendation)) {
    return undefined;
  }

  const id = payload.recommendation.id;
  if (typeof id !== "string" || !RECOMMENDATION_ID_PATTERN.test(id)) {
    return undefined;
  }
  return { id };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
