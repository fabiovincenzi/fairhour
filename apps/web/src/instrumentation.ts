/**
 * Starts the background webhook delivery worker with the Next.js server. The worker claims due
 * `webhook_deliveries` rows and delivers them with signatures, retries and SSRF checks. Polling is
 * in-process because Fairhour ships as a single self-hosted app; `SKIP LOCKED` in the queue keeps
 * several instances safe. Set `WEBHOOK_WORKER_ENABLED=false` to turn it off.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.NEXT_PHASE === "phase-production-build") return;
    if (process.env.WEBHOOK_WORKER_ENABLED === "false") return;

    const { createLogger, runWebhookDeliveryCycle, WEBHOOK_WORKER_INTERVAL_MS } =
      await import("@fairhour/api");
    const logger = createLogger();

    try {
      const [{ WebhookDeliveryQueue }, { getDatabase }] = await Promise.all([
        import("@fairhour/db/webhooks"),
        import("@/lib/db"),
      ]);
      const store = new WebhookDeliveryQueue(getDatabase().db);
      let running = false;

      const tick = async (): Promise<void> => {
        if (running) return;
        running = true;
        try {
          await runWebhookDeliveryCycle({ store });
        } catch (error) {
          logger.error({ err: error }, "webhook delivery cycle failed");
        } finally {
          running = false;
        }
      };

      const timer = setInterval(() => {
        void tick();
      }, WEBHOOK_WORKER_INTERVAL_MS);
      timer.unref();
      void tick();
    } catch (error) {
      logger.error({ err: error }, "webhook worker did not start");
    }
  }
}
