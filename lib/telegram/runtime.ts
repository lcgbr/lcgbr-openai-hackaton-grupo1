import {
  InMemoryTelegramIdempotencyStore,
  type TelegramApplication,
  type TelegramIdempotencyStore,
} from "./application";
import { createDemoTelegramApplication } from "./demo-application";

export type TelegramRuntime = {
  application: TelegramApplication;
  idempotency: TelegramIdempotencyStore;
};

const runtimeSymbol = Symbol.for("memoria-de-balcao.telegram-runtime");

type GlobalWithTelegramRuntime = typeof globalThis & {
  [runtimeSymbol]?: TelegramRuntime;
};

const globalRuntime = globalThis as GlobalWithTelegramRuntime;

export function getTelegramRuntime(): TelegramRuntime {
  if (!globalRuntime[runtimeSymbol]) {
    globalRuntime[runtimeSymbol] = {
      application: createDemoTelegramApplication(),
      idempotency: new InMemoryTelegramIdempotencyStore(),
    };
  }

  return globalRuntime[runtimeSymbol];
}

/**
 * Composition hook for the application's server bootstrap or integration tests.
 */
export function configureTelegramRuntime(
  overrides: Partial<TelegramRuntime>,
): TelegramRuntime {
  const current = getTelegramRuntime();
  const next = { ...current, ...overrides };
  globalRuntime[runtimeSymbol] = next;
  return next;
}
