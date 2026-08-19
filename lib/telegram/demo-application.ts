import { generateCustomerReply } from "@/lib/ai";
import type { TelegramApplication } from "./application";

const CALLBACK_ID_PATTERN = /^[A-Za-z0-9_-]{1,56}$/;
const HERMAN_ID = "cust-herman";

export function createDemoTelegramApplication(): TelegramApplication {
  return {
    async onStart({ message, demoCustomerKey }) {
      if (demoCustomerKey === "herman") {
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

    async onText({ update, message }) {
      const text = message.text?.trim() ?? "";
      if (!text) return;

      try {
        const {
          ensureDemoSeeded,
          getCustomerMemoryByTelegramIdentity,
          recordTelegramConversationEvent,
        } = await import("@/lib/data/d1-repository");
        await ensureDemoSeeded();
        const memory = await getCustomerMemoryByTelegramIdentity({
          externalUserId: String(message.from?.id ?? message.chat.id),
          externalChatId: String(message.chat.id),
          username: message.from?.username ?? message.chat.username ?? null,
        });

        if (!memory) {
          return {
            replies: [
              {
                text: "Ainda não consegui identificar seu cadastro neste Telegram. Abra novamente o link de atendimento enviado pela pizzaria e toque em Iniciar.",
              },
            ],
          };
        }

        const generated = await generateCustomerReply({
          customer: {
            id: memory.id,
            displayName: memory.displayName,
          },
          facts: memory.facts
            .filter((fact) => fact.status === "ACTIVE")
            .map((fact) => ({
              type: fact.type,
              value: fact.value,
              valueText: fact.valueText,
            })),
          orders: memory.orders.map((order) => ({
            id: order.id,
            status: order.status,
            totalCents: order.totalCents,
            placedAt: order.placedAt,
            addressLabel: order.addressLabel,
            items: order.items.map((item) => ({
              name: item.nameSnapshot,
              quantity: item.quantity,
              unitPriceCents: item.unitPriceCents,
              customizations: item.customizations,
            })),
          })),
          recentEvents: memory.events
            .filter(
              (event) =>
                event.type === "MESSAGE_INBOUND" ||
                event.type === "MESSAGE_OUTBOUND",
            )
            .map((event) => ({
              type: event.type,
              occurredAt: event.occurredAt,
              payload: event.payload,
            })),
          customerMessage: text,
        });

        await Promise.all([
          recordTelegramConversationEvent({
            customerId: memory.id,
            updateId: update.update_id,
            direction: "inbound",
            text,
          }),
          recordTelegramConversationEvent({
            customerId: memory.id,
            updateId: update.update_id,
            direction: "outbound",
            text: generated.text,
            metadata: {
              aiSource: generated.metadata.source,
              model: generated.metadata.model,
              responseId: generated.metadata.responseId,
              inputTokens: generated.metadata.inputTokens,
              outputTokens: generated.metadata.outputTokens,
            },
          }),
        ]);

        return {
          replies: [
            {
              text: generated.text,
            },
          ],
        };
      } catch (error) {
        console.error("Telegram customer service failed", error);
        return {
          replies: [
            {
              text: "Recebi sua mensagem, mas não consegui consultar seu histórico agora. Tente novamente em instantes, por favor.",
            },
          ],
        };
      }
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
