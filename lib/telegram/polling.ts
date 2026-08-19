import type { TelegramApplication } from "./application";
import type { TelegramBotClient } from "./client";
import { dispatchTelegramUpdate } from "./webhook";

export type TelegramPollingCursor = {
  get(): Promise<number | undefined>;
  set(updateId: number): Promise<void>;
};

export type TelegramPollingResult = {
  processed: number;
  lastUpdateId: number | null;
};

/**
 * Pulls one bounded batch from Telegram. This is the private-site alternative
 * to a public webhook: a Cron Trigger invokes it and the D1 cursor makes each
 * successful update durable before the next run.
 */
export async function pollTelegramUpdates(args: {
  client: TelegramBotClient;
  application: TelegramApplication;
  cursor: TelegramPollingCursor;
  limit?: number;
}): Promise<TelegramPollingResult> {
  const currentCursor = await args.cursor.get();
  const updates = await args.client.getUpdates({
    offset: currentCursor === undefined ? undefined : currentCursor + 1,
    limit: args.limit ?? 100,
    timeout: 0,
    allowed_updates: ["message", "callback_query"],
  });

  let processed = 0;
  let lastUpdateId = currentCursor ?? null;
  for (const update of updates.slice().sort((left, right) => left.update_id - right.update_id)) {
    await dispatchTelegramUpdate(update, {
      client: args.client,
      application: args.application,
      idempotency: {
        // Polling owns delivery order through its offset/cursor. The interface
        // remains present because webhook dispatch shares the same transport.
        async claim() {
          return true;
        },
      },
    });
    await args.cursor.set(update.update_id);
    lastUpdateId = update.update_id;
    processed += 1;
  }

  return { processed, lastUpdateId };
}
