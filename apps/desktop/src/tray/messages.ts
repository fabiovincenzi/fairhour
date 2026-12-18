import type { Locale } from "../i18n/messages";

export interface TrayMessages {
  readonly start: string;
  readonly stop: string;
  readonly idle: string;
  readonly running: string;
  readonly projects: string;
  readonly noProjects: string;
  readonly noProject: string;
  readonly show: string;
  readonly quit: string;
  readonly tooltip: string;
  readonly loadFailed: string;
  readonly startFailed: string;
  readonly stopFailed: string;
}

const en: TrayMessages = {
  start: "Start timer",
  stop: "Stop timer",
  idle: "No timer running",
  running: "Running",
  projects: "Projects",
  noProjects: "No projects yet",
  noProject: "No project",
  show: "Show Fairhour",
  quit: "Quit Fairhour",
  tooltip: "Fairhour",
  loadFailed: "Could not load your Fairhour projects. Check the server and reconnect.",
  startFailed: "Could not start the timer. Check the server and try again.",
  stopFailed: "Could not stop the timer. Check the server and try again.",
};

const it: TrayMessages = {
  start: "Avvia timer",
  stop: "Ferma timer",
  idle: "Nessun timer in corso",
  running: "In corso",
  projects: "Progetti",
  noProjects: "Ancora nessun progetto",
  noProject: "Nessun progetto",
  show: "Mostra Fairhour",
  quit: "Esci da Fairhour",
  tooltip: "Fairhour",
  loadFailed: "Impossibile caricare i progetti Fairhour. Controlla il server e riconnettiti.",
  startFailed: "Impossibile avviare il timer. Controlla il server e riprova.",
  stopFailed: "Impossibile fermare il timer. Controlla il server e riprova.",
};

export const trayMessages: Record<Locale, TrayMessages> = { en, it };
