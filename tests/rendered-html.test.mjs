import assert from "node:assert/strict";
import test from "node:test";

// Integration tests must never spend tokens or send a real Telegram message,
// even when the developer running them has a populated local environment.
process.env.OPENAI_API_KEY = "";
process.env.TELEGRAM_BOT_TOKEN = "";
process.env.TELEGRAM_DEMO_CHAT_ID = "";

const workerUrl = new URL("../dist/server/index.js", import.meta.url);
workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
const workerPromise = import(workerUrl.href).then((module) => module.default);

async function fetchApp(path = "/", init = {}) {
  const worker = await workerPromise;
  return worker.fetch(
    new Request(new URL(path, "http://localhost"), init),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );
}

test("renderiza a experiência da Memória de Balcão no servidor", async () => {
  const response = await fetchApp();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<html[^>]+lang="pt-BR"/i);
  assert.match(html, /<title>Memória de Balcão<\/title>/i);
  assert.match(html, /Próximas oportunidades/i);
  assert.match(html, /O comércio lembra\. O cliente só confirma\./i);
  assert.match(html, /<span>clientes<\/span><strong>12<\/strong>/i);
  assert.match(html, /<span>pedidos<\/span><strong>48<\/strong>/i);
  assert.match(html, /Cardápio com disponibilidade infinita/i);
  assert.match(html, /Analisar com IA/i);
  assert.match(html, /Fila de aprovação/i);
  assert.match(html, /Contexto enviado para personalização/i);
  assert.match(html, /Aprovar e (?:agendar no Telegram|enviar agora)/i);
  assert.match(html, /aria-label="Navegação principal"/i);

  assert.doesNotMatch(html, /Your site is taking shape|Building your site/i);
  assert.doesNotMatch(html, /react-loading-skeleton|sites-skeleton/i);
  assert.doesNotMatch(html, /name="codex-preview"/i);
});

test("valida o orçamento Top N antes de executar a NBA", async () => {
  for (const topN of [0, 13, 1.5]) {
    const response = await fetchApp("/api/nba", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ topN }),
    });
    assert.equal(response.status, 400);
    const payload = await response.json();
    assert.match(payload.error, /topN/i);
  }
});

test("analisa somente a coorte solicitada e identifica a contingência", async () => {
  const response = await fetchApp("/api/nba", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ topN: 3 }),
  });
  assert.equal(response.status, 200);

  const payload = await response.json();
  assert.equal(payload.ok, true);
  assert.equal(payload.topN, 3);
  assert.equal(payload.mode, "fallback");
  assert.equal(payload.recommendations.length, 3);
  assert.equal(payload.analyzedCustomerIds.length, 3);
  assert.deepEqual(
    payload.recommendations.map((item) => item.customerId),
    payload.analyzedCustomerIds,
  );
  assert.equal(payload.recommendation.customerId, "cust-herman");
  assert.equal(payload.recommendation.mode, "fallback");
  assert.match(payload.recommendation.message, /^Oi, Herman!/i);
  assert.match(payload.recommendation.message, /R\$/i);
  assert.equal(payload.usage.totalTokens, 0);
});

test("não envia uma recomendação que não existe na fonte canônica", async () => {
  const response = await fetchApp("/api/telegram/send", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      recommendation: {
        id: "rec-integration-001",
        message: "Mensagem sintética para o teste.",
      },
    }),
  });
  assert.equal(response.status, 409);
  const payload = await response.json();
  assert.equal(payload.delivered, false);
  assert.equal(payload.simulated, false);
  assert.equal(payload.error, "recommendation_unavailable");
});

test("não aceita payload arbitrário no endpoint de envio", async () => {
  const response = await fetchApp("/api/telegram/send", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      recommendation: {
        id: "../chat-inválido",
        message: "x".repeat(4_097),
      },
    }),
  });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), {
    delivered: false,
    simulated: false,
    error: "invalid_recommendation",
  });
});
