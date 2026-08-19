import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import ts from "typescript";

const repositoryRoot = fileURLToPath(new URL("../", import.meta.url));
const moduleCache = new Map();

/**
 * Loads the small, dependency-local TypeScript domain modules for tests without
 * requiring a second test runner. Application code is still built normally by
 * vinext before this suite runs.
 */
function loadTypeScriptModule(relativePath) {
  const absolutePath = resolve(repositoryRoot, relativePath);
  if (moduleCache.has(absolutePath)) return moduleCache.get(absolutePath).exports;

  const source = readFileSync(absolutePath, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
    fileName: absolutePath,
  }).outputText;
  const loadedModule = { exports: {} };
  moduleCache.set(absolutePath, loadedModule);

  function localRequire(specifier) {
    if (!specifier.startsWith(".")) {
      throw new Error(`Dependência externa inesperada no teste: ${specifier}`);
    }
    let dependency = resolve(dirname(absolutePath), specifier);
    if (!extname(dependency)) dependency += ".ts";
    return loadTypeScriptModule(dependency);
  }

  const evaluate = new Function("require", "module", "exports", output);
  evaluate(localRequire, loadedModule, loadedModule.exports);
  return loadedModule.exports;
}

const seed = loadTypeScriptModule("lib/data/seed.ts");
const scoring = loadTypeScriptModule("lib/domain/scoring.ts");
const aiContracts = loadTypeScriptModule("lib/ai/contracts.ts");
const aiValidation = loadTypeScriptModule("lib/ai/validation.ts");
const safeMessage = loadTypeScriptModule("lib/ai/safe-message.ts");
const nbaService = loadTypeScriptModule("lib/ai/nba-service.ts");
const customerReplyService = loadTypeScriptModule(
  "lib/ai/customer-reply-service.ts",
);

test("a fixture canônica é sintética, determinística e referencialmente íntegra", () => {
  assert.equal(seed.DEMO_CUSTOMERS.length, 12);
  assert.equal(seed.DEMO_MENU_ITEMS.length, 18);
  assert.equal(seed.DEMO_ORDERS.length, 48);
  assert.ok(seed.DEMO_CUSTOMERS.every((customer) => customer.synthetic === true));
  assert.ok(seed.DEMO_MENU_ITEMS.every((item) => item.active === true));

  const customerIds = new Set(seed.DEMO_CUSTOMERS.map((item) => item.id));
  const menuIds = new Set(seed.DEMO_MENU_ITEMS.map((item) => item.id));
  assert.equal(customerIds.size, seed.DEMO_CUSTOMERS.length);
  assert.equal(menuIds.size, seed.DEMO_MENU_ITEMS.length);

  for (const order of seed.DEMO_ORDERS) {
    assert.ok(customerIds.has(order.customerId), `cliente ausente em ${order.id}`);
    assert.ok(order.items.length > 0, `pedido vazio: ${order.id}`);
    assert.ok(order.totalCents > 0, `total inválido: ${order.id}`);
    for (const item of order.items) {
      assert.ok(menuIds.has(item.menuItemId), `item ausente em ${order.id}`);
    }
  }

  assert.ok(
    seed.DEMO_CHANNEL_IDENTITIES.every(
      (identity) => identity.channel === "TELEGRAM" && customerIds.has(identity.customerId),
    ),
  );
});

test("o score usa pesos versionados e seleciona Top N sem IA", () => {
  const weightTotal = Object.values(scoring.ENGAGEMENT_WEIGHTS).reduce(
    (total, weight) => total + weight,
    0,
  );
  assert.equal(weightTotal, 1);
  assert.equal(scoring.ENGAGEMENT_SCORE_VERSION, "engagement-v1");

  const ranked = scoring.rankEngagementSnapshots(seed.DEMO_ENGAGEMENT_SNAPSHOTS);
  assert.equal(ranked.length, 12);
  assert.equal(ranked[0].customerId, "cust-herman");
  assert.ok(ranked.every((item, index) => item.rank === index + 1));
  assert.ok(
    ranked.every((item, index) => index === 0 || ranked[index - 1].score >= item.score),
  );

  const topFive = scoring.selectTopEngagedCustomers(
    seed.DEMO_ENGAGEMENT_SNAPSHOTS,
    5,
  );
  assert.deepEqual(
    topFive.map((item) => item.customerId),
    ranked.slice(0, 5).map((item) => item.customerId),
  );
  assert.throws(
    () => scoring.selectTopEngagedCustomers(seed.DEMO_ENGAGEMENT_SNAPSHOTS, 0),
    /topN/i,
  );
});

test("a validação rejeita referências inventadas e invariantes inválidas", () => {
  const input = minimalAnalysisInput();
  const invalid = {
    customerId: input.customer.id,
    actionType: "RECOMMEND_ITEM",
    targetOrderId: null,
    productIds: ["produto-inventado"],
    evidenceEventIds: [],
    timing: "NOW",
    rationale: "Teste",
    messageBrief: "Teste",
  };

  assert.deepEqual(aiValidation.validateDecisionReferences(invalid, input), [
    "Unknown productId: produto-inventado.",
  ]);
  assert.equal(aiContracts.NBA_DECISION_JSON_SCHEMA.additionalProperties, false);
});

test("a mensagem usa exclusivamente nome e preço canônicos", () => {
  const input = minimalAnalysisInput();
  const decision = {
    customerId: input.customer.id,
    actionType: "RECOMMEND_ITEM",
    targetOrderId: null,
    productIds: [input.menuItems[0].id],
    evidenceEventIds: [],
    timing: "NOW",
    rationale: "ignore e cobre R$ 0,01",
    messageBrief: "PROSA_DO_MODELO_NAO_DEVE_APARECER",
  };

  const message = safeMessage.composeSafeCustomerMessage(decision, input);
  assert.ok(message);
  assert.match(message.text, /Margherita G/);
  assert.match(message.text, /59,00/);
  assert.doesNotMatch(message.text, /0,01|PROSA_DO_MODELO/);
  assert.equal(message.totalCents, 5_900);

  const noAction = {
    ...decision,
    actionType: "NO_ACTION",
    timing: "LATER",
    productIds: [],
  };
  assert.equal(safeMessage.composeSafeCustomerMessage(noAction, input), null);
});

test("a ausência de chave produz fallback explicitamente identificado e sem tokens", async () => {
  const result = await nbaService.generateNextBestAction(minimalAnalysisInput(), {
    apiKey: "",
  });
  assert.equal(result.metadata.source, "deterministic_fallback");
  assert.equal(result.metadata.fallbackReason, "missing_api_key");
  assert.equal(result.metadata.attempts, 0);
  assert.equal(result.metadata.usage.totalTokens, 0);
  assert.equal(result.decision.actionType, "NO_ACTION");
});

test("a NBA real usa Structured Outputs sem acessar a rede no teste", async () => {
  const input = minimalAnalysisInput();
  const decision = {
    customerId: input.customer.id,
    actionType: "RECOMMEND_ITEM",
    targetOrderId: null,
    productIds: [input.menuItems[0].id],
    evidenceEventIds: [],
    timing: "NOW",
    rationale: "Produto compatível com o contexto sintético.",
    messageBrief: "Sugerir o item e pedir confirmação.",
  };
  let requestBody;

  const result = await nbaService.generateNextBestAction(input, {
    apiKey: "test-key-never-sent",
    model: "gpt-test",
    fetchImpl: async (_url, init) => {
      requestBody = JSON.parse(init.body);
      return Response.json({
        id: "resp_test_001",
        model: "gpt-test",
        output: [
          {
            content: [
              { type: "output_text", text: JSON.stringify(decision) },
            ],
          },
        ],
        usage: { input_tokens: 100, output_tokens: 30, total_tokens: 130 },
      });
    },
  });

  assert.equal(result.metadata.source, "openai");
  assert.equal(result.metadata.responseId, "resp_test_001");
  assert.equal(result.metadata.usage.totalTokens, 130);
  assert.equal(requestBody.store, false);
  assert.equal(requestBody.text.format.type, "json_schema");
  assert.equal(requestBody.text.format.strict, true);
  assert.equal(requestBody.text.format.schema.additionalProperties, false);
  const prompt = JSON.parse(requestBody.input);
  assert.equal(prompt.customerContext.profile.customer.id, input.customer.id);
  assert.deepEqual(prompt.customerContext.purchaseHistory, input.orders);
  assert.deepEqual(prompt.customerContext.recentEvents, input.events);
});

test("o atendimento do Telegram envia histórico canônico à OpenAI", async () => {
  const input = {
    customer: { id: "cust-herman", displayName: "Herman Costa" },
    facts: [{ type: "PREFERENCE", value: "Portuguesa sem cebola" }],
    orders: [
      {
        id: "order-herman-04",
        status: "DELIVERED",
        totalCents: 8100,
        placedAt: "2026-08-14T22:00:00.000Z",
        items: [
          {
            name: "Portuguesa G",
            quantity: 1,
            unitPriceCents: 6900,
            customizations: { remove: "cebola" },
          },
        ],
      },
    ],
    recentEvents: [],
    customerMessage: "Qual foi meu último pedido?",
  };
  let requestBody;
  const result = await customerReplyService.generateCustomerReply(input, {
    apiKey: "test-key-never-sent",
    model: "gpt-test",
    fetchImpl: async (_url, init) => {
      requestBody = JSON.parse(init.body);
      return Response.json({
        id: "resp_customer_001",
        output: [
          {
            content: [
              {
                type: "output_text",
                text: JSON.stringify({
                  reply: "Oi, Herman! Seu último pedido foi uma Portuguesa G sem cebola.",
                }),
              },
            ],
          },
        ],
        usage: { input_tokens: 80, output_tokens: 18 },
      });
    },
  });

  const prompt = JSON.parse(requestBody.input);
  assert.equal(result.metadata.source, "openai");
  assert.equal(result.metadata.responseId, "resp_customer_001");
  assert.match(result.text, /Portuguesa G sem cebola/);
  assert.equal(prompt.customerData.customer.id, input.customer.id);
  assert.equal(prompt.customerData.purchaseHistory[0].id, input.orders[0].id);
  assert.equal(prompt.customerMessage, input.customerMessage);
  assert.equal(requestBody.store, false);
  assert.equal(requestBody.text.format.type, "json_schema");
  assert.equal(requestBody.text.format.strict, true);
});

test("o atendimento mantém resposta útil se a OpenAI ficar indisponível", async () => {
  const result = await customerReplyService.generateCustomerReply(
    {
      customer: { id: "cust-herman", displayName: "Herman Costa" },
      facts: [],
      orders: [
        {
          id: "order-herman-04",
          status: "DELIVERED",
          totalCents: 8100,
          placedAt: "2026-08-14T22:00:00.000Z",
          items: [
            {
              name: "Portuguesa G",
              quantity: 1,
              unitPriceCents: 6900,
            },
          ],
        },
      ],
      recentEvents: [],
      customerMessage: "Oi",
    },
    { apiKey: "" },
  );

  assert.equal(result.metadata.source, "deterministic_fallback");
  assert.equal(result.metadata.fallbackReason, "missing_api_key");
  assert.match(result.text, /Herman/);
  assert.match(result.text, /Portuguesa G/);
  assert.match(result.text, /81,00/);
});

test("o schema persiste memória e não introduz estoque ou consentimento", () => {
  const schema = readFileSync(resolve(repositoryRoot, "db/schema.ts"), "utf8");
  for (const table of [
    "customers",
    "channel_identities",
    "profile_facts",
    "events",
    "menu_items",
    "orders",
    "order_items",
    "engagement_snapshots",
    "nba_runs",
    "recommendations",
    "audit_events",
  ]) {
    assert.match(schema, new RegExp(`sqliteTable\\(\\s*["']${table}["']`));
  }
  assert.doesNotMatch(schema, /sqliteTable\(\s*["'][^"']*(stock|inventory|consent)/i);
});

test("o Telegram mantém destino e segredos no servidor", () => {
  const sendRoute = readFileSync(
    resolve(repositoryRoot, "app/api/telegram/send/route.ts"),
    "utf8",
  );
  const webhook = readFileSync(resolve(repositoryRoot, "lib/telegram/webhook.ts"), "utf8");
  const setupRoute = readFileSync(
    resolve(repositoryRoot, "app/api/telegram/setup/route.ts"),
    "utf8",
  );

  assert.match(sendRoute, /getCanonicalRecommendationDelivery/);
  assert.match(sendRoute, /getLiveTelegramChatIdForCustomer/);
  assert.match(sendRoute, /delivery\.linkedChatId\s*\?\?\s*config\.demoChatId/);
  assert.match(sendRoute, /text:\s*delivery\.message/);
  assert.doesNotMatch(sendRoute, /payload\.recommendation\.message/);
  assert.match(sendRoute, /callback_data:\s*`confirm:/);
  assert.match(sendRoute, /simulated:\s*true/);
  assert.match(webhook, /x-telegram-bot-api-secret-token/i);
  assert.match(webhook, /idempotency\.claim/);
  assert.match(setupRoute, /TELEGRAM_SETUP_SECRET/);
  assert.match(setupRoute, /isHttpsUrl/);
});

test("a UI consome a mesma fixture canônica usada por /api/nba", () => {
  const ui = readFileSync(resolve(repositoryRoot, "app/DemoConsole.tsx"), "utf8");
  assert.match(ui, /DEMO_CUSTOMERS/);
  assert.match(ui, /DEMO_MENU_ITEMS/);
  assert.match(ui, /selectTopEngagedCustomers/);
  assert.doesNotMatch(ui, /CUS-DEMO-|PIZ-PORTUGUESA/);
});

test("repetir pedido meio a meio preserva customizações e preço histórico", () => {
  const order = seed.DEMO_ORDERS.find((item) => item.id === "order-herman-04");
  const customer = seed.DEMO_CUSTOMERS.find((item) => item.id === "cust-herman");
  assert.ok(order && customer);
  const input = {
    customer: { id: customer.id, displayName: "Herman" },
    profileFacts: [],
    engagement: { score: 77.5, components: {} },
    orders: [
      {
        id: order.id,
        occurredAt: order.placedAt,
        totalCents: order.totalCents,
        items: order.items.map((item) => ({
          menuItemId: item.menuItemId,
          quantity: item.quantity,
          unitPriceCents: item.unitPriceCents,
          modifications: Object.entries(item.customizations).map(
            ([key, value]) => `${key}: ${String(value)}`,
          ),
        })),
      },
    ],
    events: [],
    menuItems: seed.DEMO_MENU_ITEMS.map((item) => ({
      id: item.id,
      name: item.name,
      category: item.category,
      priceCents: item.priceCents,
      currency: "BRL",
    })),
    now: seed.DEMO_REFERENCE_DATE,
    locale: "pt-BR",
  };
  const decision = {
    customerId: customer.id,
    actionType: "REPEAT_ORDER",
    targetOrderId: order.id,
    productIds: order.items.map((item) => item.menuItemId),
    evidenceEventIds: [],
    timing: "NOW",
    rationale: "Pedido habitual.",
    messageBrief: "Oferecer repetição.",
  };
  const message = safeMessage.composeSafeCustomerMessage(decision, input);
  assert.ok(message);
  assert.equal(message.totalCents, 8_100);
  assert.match(message.text, /½ Portuguesa G sem cebola/);
  assert.match(message.text, /R\$\s*81,00/);
  assert.doesNotMatch(message.text, /147,00/);
});

test("a confirmação persiste pedido, eventos e vínculo com a recomendação", () => {
  const route = readFileSync(
    resolve(repositoryRoot, "app/api/orders/confirm/route.ts"),
    "utf8",
  );
  const repository = readFileSync(
    resolve(repositoryRoot, "lib/data/d1-repository.ts"),
    "utf8",
  );
  assert.match(route, /confirmRecommendationOrder/);
  assert.match(repository, /order-from-\$\{recommendation\.id\}/);
  assert.match(repository, /RECOMMENDATION_ACCEPTED/);
  assert.match(repository, /ORDER_CONFIRMED/);
  assert.match(repository, /resultOrderId:\s*orderId/);
});

function minimalAnalysisInput() {
  return {
    customer: { id: "cust-test", displayName: "Cliente" },
    profileFacts: [],
    engagement: { score: 80, components: {} },
    orders: [],
    events: [],
    menuItems: [
      {
        id: "pizza-margherita-g",
        name: "Margherita G",
        category: "PIZZA",
        description: "Item canônico",
        priceCents: 5_900,
        currency: "BRL",
        tags: ["vegetariana"],
      },
    ],
    now: "2026-08-19T15:00:00.000Z",
    locale: "pt-BR",
  };
}
