import { DEMO_EVENTS } from "@/lib/data/seed";
import type { TelegramApplication } from "./application";

const CALLBACK_ID_PATTERN = /^[A-Za-z0-9_-]{1,56}$/;
const HERMAN_ID = "cust-herman";

export function createDemoTelegramApplication(): TelegramApplication {
  const linkedHermanChats = new Set<number>();

  return {
    async onStart({ message, demoCustomerKey }) {
      if (demoCustomerKey === "herman") {
        linkedHermanChats.add(message.chat.id);
        await persistHermanTelegramLink(message);
        return {
          replies: [
            {
              text: "Oi, Herman! Reconheci seu perfil da Pizzaria do Bairro: Casa — final 42 e pagamento por Pix. Escreva “quero o de sempre” para testar a memória.",
            },
          ],
        };
      }
      return {
        replies: [
          {
            text: "Olá! Eu sou a Memória de Balcão. Use o link de demonstração para vincular um perfil fictício.",
          },
        ],
      };
    },

    async onText({ message }) {
      const text = message.text?.trim().toLocaleLowerCase("pt-BR") ?? "";
      const isHermanDemo =
        linkedHermanChats.has(message.chat.id) || text.includes("de sempre");
      if (!isHermanDemo) {
        return {
          replies: [
            {
              text: "Mensagem recebida. Neste protótipo, inicie pelo link demo_herman para testar um perfil já conhecido.",
            },
          ],
        };
      }

      const recommendationId = await persistHermanReactiveRecommendation();
      return {
        replies: [
          {
            text: "Oi, Herman! Quer repetir ½ Portuguesa G sem cebola, ½ Siciliana G e Coca-Cola 2 L por R$ 81,00? Entrega em Casa — final 42.",
            replyMarkup: {
              inline_keyboard: [
                [
                  {
                    text: "Confirmar pedido",
                    callback_data: `confirm:${recommendationId}`,
                  },
                ],
                [
                  { text: "Quero alterar", callback_data: `alter:${recommendationId}` },
                  { text: "Hoje não", callback_data: `decline:${recommendationId}` },
                ],
              ],
            },
          },
        ],
      };
    },

    async onCallbackQuery({ callbackQuery }) {
      const parsed = parseCallback(callbackQuery.data);
      if (!parsed) {
        return { answer: { text: "Ação inválida.", showAlert: true } };
      }

      if (parsed.action === "alter") {
        return {
          answer: { text: "Vamos alterar." },
          replies: [
            { text: "Claro! Escreva o que você quer mudar no pedido." },
          ],
        };
      }
      if (parsed.action === "decline") {
        await recordDecline(parsed.recommendationId, callbackQuery.from.id);
        return {
          answer: { text: "Tudo certo — não enviaremos o pedido." },
          replies: [{ text: "Sem problema, Herman. Quando quiser, estamos por aqui." }],
        };
      }

      if (parsed.recommendationId === "demo-herman") {
        return {
          answer: { text: "Pedido confirmado no modo de demonstração." },
          replies: [
            {
              text: "✅ Pedido confirmado por R$ 81,00 para Casa — final 42. A pizzaria já recebeu.",
            },
          ],
        };
      }

      try {
        const { approveRecommendation, confirmRecommendationOrder } = await import(
          "@/lib/data/d1-repository"
        );
        await approveRecommendation(
          parsed.recommendationId,
          `telegram:${callbackQuery.from.id}`,
        );
        const order = await confirmRecommendationOrder({
          recommendationId: parsed.recommendationId,
          channel: "TELEGRAM",
        });
        return {
          answer: { text: "Pedido confirmado!" },
          replies: [
            {
              text: `✅ Pedido ${order.id} confirmado por ${formatMoney(order.totalCents)} para ${order.addressLabel ?? "o endereço salvo"}.`,
            },
          ],
        };
      } catch (error) {
        console.warn("Telegram callback using demo confirmation", error);
        return {
          answer: { text: "Confirmado no modo de demonstração." },
          replies: [
            {
              text: "✅ Pedido confirmado por R$ 81,00 para Casa — final 42.",
            },
          ],
        };
      }
    },
  };
}

async function persistHermanTelegramLink(
  message: Parameters<NonNullable<TelegramApplication["onStart"]>>[0]["message"],
) {
  try {
    const { ensureDemoSeeded, linkLiveTelegramIdentity } = await import(
      "@/lib/data/d1-repository"
    );
    await ensureDemoSeeded();
    await linkLiveTelegramIdentity({
      customerId: HERMAN_ID,
      externalUserId: String(message.from?.id ?? message.chat.id),
      externalChatId: String(message.chat.id),
      username: message.from?.username ?? message.chat.username ?? null,
    });
  } catch (error) {
    // Linking must never prevent Telegram from acknowledging /start. The user
    // can retry once D1 is available.
    console.warn("Telegram demo chat link not persisted", error);
  }
}

async function persistHermanReactiveRecommendation() {
  const fallbackId = "demo-herman";
  try {
    const {
      ensureDemoSeeded,
      recordNbaRun,
      recordRecommendation,
    } = await import("@/lib/data/d1-repository");
    await ensureDemoSeeded();
    const runId = `nba-run-${crypto.randomUUID()}`;
    const recommendationId = `rec-${crypto.randomUUID()}`;
    const evidenceEventIds = DEMO_EVENTS
      .filter((event) => event.customerId === HERMAN_ID)
      .sort((left, right) => Date.parse(right.occurredAt) - Date.parse(left.occurredAt))
      .slice(0, 3)
      .map((event) => event.id);
    await recordNbaRun({
      id: runId,
      topN: 1,
      model: "reactive-memory-v1",
      source: "deterministic_fallback",
      status: "COMPLETED",
      metadata: { channel: "TELEGRAM", flow: "reactive_personalization" },
    });
    await recordRecommendation({
      id: recommendationId,
      customerId: HERMAN_ID,
      nbaRunId: runId,
      actionType: "REPEAT_ORDER",
      targetOrderId: "order-herman-04",
      productIds: [
        "pizza-portuguesa-g",
        "pizza-siciliana-g",
        "bebida-coca-2l",
      ],
      evidenceEventIds,
      timing: "NOW",
      rationale: "O cliente pediu explicitamente o pedido habitual já identificado no histórico.",
      message: "Repetir pedido habitual de sexta por R$ 81,00.",
      status: "APPROVED",
    });
    return recommendationId;
  } catch (error) {
    console.warn("Telegram reactive recommendation not persisted", error);
    return fallbackId;
  }
}

async function recordDecline(recommendationId: string, telegramUserId: number) {
  if (recommendationId === "demo-herman") return;
  try {
    const { recordAuditEvent } = await import("@/lib/data/d1-repository");
    await recordAuditEvent({
      action: "RECOMMENDATION_DECLINED",
      actorType: "CUSTOMER",
      actorId: `telegram:${telegramUserId}`,
      entityType: "RECOMMENDATION",
      entityId: recommendationId,
    });
  } catch (error) {
    console.warn("Telegram decline not persisted", error);
  }
}

function parseCallback(value?: string) {
  const match = value?.match(/^(confirm|alter|decline):(.+)$/);
  if (!match || !CALLBACK_ID_PATTERN.test(match[2])) return undefined;
  return {
    action: match[1] as "confirm" | "alter" | "decline",
    recommendationId: match[2],
  };
}

function formatMoney(cents: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(cents / 100);
}
