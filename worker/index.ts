/** Cloudflare Worker entry point for the vinext-starter template. */
import { handleImageOptimization, DEFAULT_DEVICE_SIZES, DEFAULT_IMAGE_SIZES } from "vinext/server/image-optimization";
import handler from "vinext/server/app-router-entry";

interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  SCHEDULER_SECRET?: string;
  IMAGES: {
    input(stream: ReadableStream): {
      transform(options: Record<string, unknown>): {
        output(options: { format: string; quality: number }): Promise<{ response(): Response }>;
      };
    };
  };
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

interface ScheduledControllerLike {
  scheduledTime: number;
  cron: string;
  noRetry?(): void;
}

// Image security config. SVG sources with .svg extension auto-skip the
// optimization endpoint on the client side (served directly, no proxy).
// To route SVGs through the optimizer (with security headers), set
// dangerouslyAllowSVG: true in next.config.js and uncomment below:
// const imageConfig: ImageConfig = { dangerouslyAllowSVG: true };

const worker = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/_vinext/image") {
      const allowedWidths = [...DEFAULT_DEVICE_SIZES, ...DEFAULT_IMAGE_SIZES];
      return handleImageOptimization(request, {
        fetchAsset: (path) => env.ASSETS.fetch(new Request(new URL(path, request.url))),
        transformImage: async (body, { width, format, quality }) => {
          const result = await env.IMAGES.input(body).transform(width > 0 ? { width } : {}).output({ format, quality });
          return result.response();
        },
      }, allowedWidths);
    }

    return handler.fetch(request, env, ctx);
  },

  async scheduled(
    _controller: ScheduledControllerLike,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<void> {
    if (!env.SCHEDULER_SECRET) {
      console.error("Scheduled cycle skipped: SCHEDULER_SECRET is not configured");
      return;
    }

    const headers = {
      authorization: `Bearer ${env.SCHEDULER_SECRET}`,
      "content-type": "application/json",
    };
    const failures: string[] = [];

    // Poll first so a pending /start can link the chat before a due NBA is
    // dispatched in this same minute.
    for (const path of ["/api/telegram/poll", "/api/schedules/dispatch"]) {
      const response = await handler.fetch(
        new Request(`https://scheduled.internal${path}`, {
          method: "POST",
          headers,
          body: "{}",
        }),
        env,
        ctx,
      );
      if (!response.ok) failures.push(`${path}:${response.status}`);
    }

    if (failures.length > 0) {
      throw new Error(`Scheduled cycle failed (${failures.join(", ")})`);
    }
  },
};

export default worker;
