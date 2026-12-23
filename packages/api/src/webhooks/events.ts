/**
 * The events Fairhour emits today. The database accepts any dotted name, so future events can be
 * added without a migration; this list feeds the settings UI and the documentation.
 */
export const WEBHOOK_EVENTS = [
  "time_entry.created",
  "time_entry.updated",
  "time_entry.deleted",
  "invoice.created",
  "invoice.computed",
  "invoice.issued",
] as const;

export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export function isWebhookEvent(value: string): value is WebhookEvent {
  return (WEBHOOK_EVENTS as readonly string[]).includes(value);
}
