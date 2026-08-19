import {
  getTelegramConfig,
  TelegramApiError,
  TelegramBotClient,
} from "@/lib/telegram";

const TELEGRAM_MESSAGE_MAX_LENGTH = 4_096;
const RECOMMENDATION_ID_PATTERN = /^[A-Za-z0-9_-]{1,56}$/;

type ValidatedRecommendation = {
  id: string;
  message: string;
};

export async function POST(request: Request) {
  const recommendation = await readRecommendation(request);
  if (!recommendation) {
    return Response.json(
      { delivered: false, simulated: false, error: "invalid_recommendation" },
      { status: 400 },
    );
  }

  const config = getTelegramConfig();
  const persistedApproval = await approveForDelivery(recommendation.id);
  if (!config.botToken || !config.demoChatId) {
    return Response.json({
      delivered: false,
      simulated: true,
      persistedApproval,
    });
  }

  try {
    const client = new TelegramBotClient(config.botToken);
    const sentMessage = await client.sendMessage({
      chat_id: config.demoChatId,
      text: recommendation.message,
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

    return Response.json({
      delivered: true,
      simulated: false,
      messageId: sentMessage.message_id,
      persistedApproval,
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

async function approveForDelivery(recommendationId: string) {
  try {
    const { approveRecommendation, ensureDemoSeeded } = await import(
      "@/lib/data/d1-repository"
    );
    await ensureDemoSeeded();
    await approveRecommendation(recommendationId);
    return true;
  } catch (error) {
    console.warn("Recommendation delivery not persisted", error);
    return false;
  }
}

async function readRecommendation(
  request: Request,
): Promise<ValidatedRecommendation | undefined> {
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
  const message = payload.recommendation.message;
  if (
    typeof id !== "string" ||
    !RECOMMENDATION_ID_PATTERN.test(id) ||
    typeof message !== "string"
  ) {
    return undefined;
  }

  const normalizedMessage = message.trim();
  if (
    normalizedMessage.length === 0 ||
    normalizedMessage.length > TELEGRAM_MESSAGE_MAX_LENGTH
  ) {
    return undefined;
  }

  return { id, message: normalizedMessage };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
