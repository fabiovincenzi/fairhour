import type { Locale } from "../i18n/messages";

export interface IdleMessages {
  readonly title: string;
  readonly description: string;
  readonly thresholdLabel: string;
  readonly thresholdDescription: string;
  readonly thresholdInvalid: string;
  readonly saveAction: string;
  readonly savedStatus: string;
  readonly promptTemplate: string;
  readonly keepAction: string;
  readonly discardAction: string;
  readonly keptStatus: string;
  readonly discardedStatus: string;
  readonly loadFailed: string;
  readonly trimFailed: string;
}

const en: IdleMessages = {
  title: "Idle detection",
  description:
    "When a timer is running and you step away, Fairhour asks whether to keep or discard the idle time.",
  thresholdLabel: "Idle threshold (minutes)",
  thresholdDescription: "How long you can be away before Fairhour asks, from 1 to 480 minutes.",
  thresholdInvalid: "Enter a whole number of minutes between 1 and 480.",
  saveAction: "Save threshold",
  savedStatus: "Idle threshold saved.",
  promptTemplate: "Idle for {duration}: keep or discard?",
  keepAction: "Keep idle time",
  discardAction: "Discard idle time",
  keptStatus: "Idle time kept in the running entry.",
  discardedStatus: "Idle time discarded; the entry now ends where the idle period began.",
  loadFailed: "Could not read the running timer. Check the server and try again.",
  trimFailed: "Could not discard the idle time. Check the server and try again.",
};

const it: IdleMessages = {
  title: "Rilevamento inattività",
  description:
    "Quando un timer è in corso e ti allontani, Fairhour chiede se mantenere o scartare il tempo di inattività.",
  thresholdLabel: "Soglia di inattività (minuti)",
  thresholdDescription: "Quanto puoi restare lontano prima che Fairhour chieda, da 1 a 480 minuti.",
  thresholdInvalid: "Inserisci un numero intero di minuti tra 1 e 480.",
  saveAction: "Salva soglia",
  savedStatus: "Soglia di inattività salvata.",
  promptTemplate: "Inattivo per {duration}: mantenere o scartare?",
  keepAction: "Mantieni il tempo di inattività",
  discardAction: "Scarta il tempo di inattività",
  keptStatus: "Tempo di inattività mantenuto nella voce in corso.",
  discardedStatus: "Tempo di inattività scartato; la voce ora termina all'inizio dell'inattività.",
  loadFailed: "Impossibile leggere il timer in corso. Controlla il server e riprova.",
  trimFailed: "Impossibile scartare il tempo di inattività. Controlla il server e riprova.",
};

export const idleMessages: Record<Locale, IdleMessages> = { en, it };

/** Fills the idle prompt with a formatted duration such as `12 min`. */
export function formatIdlePrompt(template: string, duration: string): string {
  return template.replace("{duration}", duration);
}
