import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const repositoryRoot = fileURLToPath(root);

function read(relativePath) {
  const path = new URL(relativePath, root);
  assert.ok(existsSync(path), `arquivo esperado ausente: ${relativePath}`);
  return readFileSync(path, "utf8");
}

test("o exemplo de ambiente mantém todas as credenciais exclusivamente no servidor", () => {
  const environment = read(".env.example");
  for (const name of [
    "OPENAI_API_KEY",
    "OPENAI_MODEL",
    "TELEGRAM_BOT_TOKEN",
    "TELEGRAM_BOT_USERNAME",
    "TELEGRAM_WEBHOOK_SECRET",
    "TELEGRAM_SETUP_SECRET",
    "TELEGRAM_DEMO_CHAT_ID",
    "TELEGRAM_UPDATE_MODE",
    "TELEGRAM_WEBHOOK_URL",
    "APP_BASE_URL",
    "SCHEDULER_SECRET",
  ]) {
    assert.match(environment, new RegExp(`^${name}=`, "m"), `${name} não documentada`);
  }
  assert.match(environment, /^TELEGRAM_UPDATE_MODE=polling$/m);
  assert.doesNotMatch(environment, /NEXT_PUBLIC_/);
  assert.doesNotMatch(environment, /(?:sk-|bot\d+:)[A-Za-z0-9_-]{12,}/);

  const browserCode = read("app/DemoConsole.tsx");
  assert.doesNotMatch(
    browserCode,
    /OPENAI_API_KEY|TELEGRAM_BOT_TOKEN|TELEGRAM_WEBHOOK_SECRET|SCHEDULER_SECRET/,
  );
});

test("a NBA real usa Responses, Structured Outputs e metadados auditáveis", () => {
  const service = read("lib/ai/nba-service.ts");
  const contracts = read("lib/ai/contracts.ts");
  const route = read("app/api/nba/route.ts");

  assert.match(service, /https:\/\/api\.openai\.com\/v1\/responses/);
  assert.match(service, /process\.env\.OPENAI_API_KEY/);
  assert.match(service, /process\.env\.OPENAI_MODEL/);
  assert.match(service, /Authorization:\s*`Bearer \$\{args\.apiKey\}`/);
  assert.match(service, /type:\s*["']json_schema["']/);
  assert.match(service, /strict:\s*true/);
  assert.match(service, /store:\s*false/);
  assert.match(service, /max_output_tokens:\s*1_200/);
  assert.match(service, /missing_api_key/);
  assert.match(service, /api_error/);
  assert.match(service, /repairAttempt/);
  assert.match(contracts, /responseIds:\s*string\[\]/);
  assert.match(contracts, /cachedInputTokens/);
  assert.match(contracts, /reasoningTokens/);
  assert.match(contracts, /additionalProperties:\s*false/);

  assert.match(route, /selectTopEngagedCustomers/);
  assert.match(route, /mapWithConcurrency\(ranked,\s*2/);
  assert.match(route, /composeSafeCustomerMessage/);
  assert.match(route, /recordNbaRun/);
  assert.match(route, /recordRecommendation/);
});

test("o modo privado do Telegram usa polling durável e vincula o chat da demo", () => {
  const config = read("lib/telegram/config.ts");
  const client = read("lib/telegram/client.ts");
  const polling = read("lib/telegram/polling.ts");
  const pollRoute = read("app/api/telegram/poll/route.ts");
  const repository = read("lib/data/d1-repository.ts");
  const demoApplication = read("lib/telegram/demo-application.ts");
  const customerReplyService = read("lib/ai/customer-reply-service.ts");
  const worker = read("worker/index.ts");
  const wrangler = read("wrangler.jsonc");

  assert.match(config, /updateMode:\s*["']polling["']\s*\|\s*["']webhook["']/);
  assert.match(config, /\?\s*["']webhook["']\s*:\s*["']polling["']/);
  assert.match(client, /getUpdates\(/);
  assert.match(polling, /currentCursor\s*\+\s*1/);
  assert.match(polling, /allowed_updates:\s*\[["']message["'],\s*["']callback_query["']\]/);
  assert.match(polling, /cursor\.set\(update\.update_id\)/);
  assert.ok(
    polling.indexOf("dispatchTelegramUpdate") < polling.indexOf("cursor.set(update.update_id)"),
    "o cursor só deve avançar depois do processamento bem-sucedido",
  );

  assert.match(pollRoute, /requireSchedulerAuthorization/);
  assert.match(pollRoute, /pollTelegramUpdates/);
  assert.match(pollRoute, /processed/);
  assert.match(pollRoute, /lastUpdateId/);
  assert.match(repository, /integrationCursors/);
  assert.match(repository, /linkLiveTelegramIdentity/);
  assert.match(repository, /getLiveTelegramChatIdForCustomer/);
  assert.match(repository, /telegram-live-/);
  assert.match(demoApplication, /demoCustomerKey\s*===\s*["']herman["']/);
  assert.match(demoApplication, /linkLiveTelegramIdentity/);
  assert.match(demoApplication, /getCustomerMemoryByTelegramIdentity/);
  assert.match(demoApplication, /generateCustomerReply/);
  assert.match(demoApplication, /recordTelegramConversationEvent/);
  assert.match(customerReplyService, /api\.openai\.com\/v1\/responses/);
  assert.match(customerReplyService, /purchaseHistory/);
  assert.match(customerReplyService, /json_schema/);
  assert.match(customerReplyService, /store:\s*false/);

  assert.match(worker, /async scheduled\(/);
  assert.match(worker, /\/api\/telegram\/poll/);
  assert.match(worker, /\/api\/schedules\/dispatch/);
  assert.match(wrangler, /["']crons["']\s*:\s*\[\s*["']\* \* \* \* \*["']/);
});

test("o webhook público permanece isolado por modo e segredo", () => {
  const setup = read("app/api/telegram/setup/route.ts");
  const webhookRoute = read("app/api/telegram/webhook/route.ts");
  const webhook = read("lib/telegram/webhook.ts");
  const status = read("app/api/telegram/status/route.ts");

  assert.match(setup, /TELEGRAM_SETUP_SECRET/);
  assert.match(setup, /updateMode/);
  assert.match(setup, /webhook/);
  assert.match(setup, /allowed_updates:\s*\[["']message["'],\s*["']callback_query["']\]/);
  assert.match(webhookRoute, /updateMode/);
  assert.match(webhookRoute, /webhookSecret/);
  assert.match(webhook, /x-telegram-bot-api-secret-token/i);
  assert.match(webhook, /idempotency\.claim/);
  assert.match(status, /updateMode/);
});

test("o agendador persiste dados canônicos e protege o dispatcher", () => {
  const schema = read("db/schema.ts");
  const schedulingRoute = read("app/api/schedules/route.ts");
  const dispatchRoute = read("app/api/schedules/dispatch/route.ts");
  const validation = read("lib/scheduling/validation.ts");
  const auth = read("lib/scheduling/auth.ts");
  const dispatcher = read("lib/scheduling/dispatcher.ts");
  const repository = read("lib/data/d1-repository.ts");
  const ui = read("app/DemoConsole.tsx");

  assert.match(schema, /sqliteTable\(\s*["']message_schedules["']/);
  assert.match(schema, /messageSnapshot:\s*text\(["']message_snapshot["']\)\.notNull\(\)/);
  assert.match(schema, /scheduledFor:\s*text\(["']scheduled_for["']\)\.notNull\(\)/);
  assert.match(schema, /integration_cursors/);

  assert.match(schedulingRoute, /export async function GET/);
  assert.match(schedulingRoute, /export async function POST/);
  assert.match(schedulingRoute, /export async function DELETE/);
  assert.match(validation, /America\/Sao_Paulo/);
  assert.match(validation, /schedule_must_be_future/);
  assert.match(validation, /SCHEDULE_MAX_HORIZON_MS/);
  assert.match(auth, /process\.env\.SCHEDULER_SECRET/);
  assert.match(auth, /x-scheduler-secret/);
  assert.match(auth, /Bearer/);
  assert.match(dispatchRoute, /requireSchedulerAuthorization/);
  assert.match(dispatcher, /claimDueMessageSchedules/);
  assert.match(dispatcher, /getCanonicalScheduleDelivery/);
  assert.match(dispatcher, /getLiveTelegramChatIdForCustomer/);
  assert.match(dispatcher, /markMessageScheduleSent/);
  assert.match(dispatcher, /markMessageScheduleFailed/);
  assert.match(repository, /status:\s*["']SENDING["']/);
  assert.match(repository, /eq\(messageSchedules\.status,\s*["']SCHEDULED["']\)/);
  assert.match(repository, /recommendation\.message\?\.trim\(\)/);
  assert.match(repository, /MESSAGE_SCHEDULED/);
  assert.match(repository, /MESSAGE_DISPATCHED/);

  assert.match(ui, /type=["']datetime-local["']/);
  assert.match(ui, /fetch\(["']\/api\/schedules["']/);
  assert.match(ui, /America\/Sao_Paulo/);
  assert.match(ui, /Agendar/);
});

test("a migration inclui agendas e cursor de integração", () => {
  const migrationDirectory = resolve(repositoryRoot, "drizzle");
  const sql = readdirSync(migrationDirectory)
    .filter((name) => name.endsWith(".sql"))
    .map((name) => read(`drizzle/${name}`))
    .join("\n");
  assert.match(sql, /CREATE TABLE [`"]message_schedules[`"]/);
  assert.match(sql, /CREATE TABLE [`"]integration_cursors[`"]/);
});

test("a documentação diferencia Site privado, polling e webhook público", () => {
  const documentation = [read("README.md"), read("ARCHITECTURE.md"), read("DEMO_SCRIPT.md")].join("\n");
  assert.match(documentation, /owner-only/i);
  assert.match(documentation, /polling/i);
  assert.match(documentation, /webhook público/i);
  assert.match(documentation, /Cron Trigger/);
  assert.match(documentation, /\/api\/telegram\/poll/);
  assert.match(documentation, /\/api\/schedules\/dispatch/);
  assert.match(documentation, /mode.*openai/is);
  assert.match(documentation, /não cole chaves/i);
  assert.match(documentation, /developers\.openai\.com\/api\/docs\/guides\/structured-outputs/);
  assert.match(documentation, /core\.telegram\.org\/bots/);
});
