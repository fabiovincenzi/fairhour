export type Locale = "en" | "it";

export interface Messages {
  readonly appName: string;
  readonly tagline: string;
  readonly connectTitle: string;
  readonly connectDescription: string;
  readonly serverLabel: string;
  readonly serverDescription: string;
  readonly serverPlaceholder: string;
  readonly tokenLabel: string;
  readonly tokenDescription: string;
  readonly tokenPlaceholder: string;
  readonly connectAction: string;
  readonly serverRequired: string;
  readonly serverInvalid: string;
  readonly tokenRequired: string;
  readonly connectedTitle: string;
  readonly serverValueLabel: string;
  readonly authValueLabel: string;
  readonly authValue: string;
  readonly disconnectAction: string;
  readonly quickAddTitle: string;
  readonly quickAddDescription: string;
  readonly quickAddInputLabel: string;
  readonly quickAddPlaceholder: string;
  readonly quickAddDurationLabel: string;
  readonly quickAddEmpty: string;
  readonly quickAddConfidenceLabel: string;
  readonly confidenceHigh: string;
  readonly confidenceMedium: string;
  readonly confidenceLow: string;
}

const en: Messages = {
  appName: "Fairhour",
  tagline: "Every hour, fairly billed.",
  connectTitle: "Connect to your Fairhour server",
  connectDescription:
    "Use a personal access token from your account. The token stays on this device.",
  serverLabel: "Server URL",
  serverDescription: "The address of your Fairhour server, for example http://localhost:3000.",
  serverPlaceholder: "http://localhost:3000",
  tokenLabel: "Personal access token",
  tokenDescription: "Create one in Settings → Tokens on your Fairhour server.",
  tokenPlaceholder: "fh_pat_…",
  connectAction: "Connect",
  serverRequired: "Enter the server URL.",
  serverInvalid: "Enter a valid http or https URL.",
  tokenRequired: "Enter your personal access token.",
  connectedTitle: "Connected",
  serverValueLabel: "Server",
  authValueLabel: "Authentication",
  authValue: "Personal access token",
  disconnectAction: "Disconnect",
  quickAddTitle: "Quick add",
  quickAddDescription: "Type a duration the same way as in the web app.",
  quickAddInputLabel: "Time entry",
  quickAddPlaceholder: "2h30m writing the proposal",
  quickAddDurationLabel: "Duration",
  quickAddEmpty: "No duration recognised yet.",
  quickAddConfidenceLabel: "Confidence",
  confidenceHigh: "High",
  confidenceMedium: "Check before saving",
  confidenceLow: "Needs a fix",
};

const it: Messages = {
  appName: "Fairhour",
  tagline: "Ogni ora, fatturata con equità.",
  connectTitle: "Connetti il tuo server Fairhour",
  connectDescription:
    "Usa un token di accesso personale del tuo account. Il token resta su questo dispositivo.",
  serverLabel: "URL del server",
  serverDescription: "L'indirizzo del tuo server Fairhour, ad esempio http://localhost:3000.",
  serverPlaceholder: "http://localhost:3000",
  tokenLabel: "Token di accesso personale",
  tokenDescription: "Creane uno in Impostazioni → Token sul tuo server Fairhour.",
  tokenPlaceholder: "fh_pat_…",
  connectAction: "Connetti",
  serverRequired: "Inserisci l'URL del server.",
  serverInvalid: "Inserisci un URL http o https valido.",
  tokenRequired: "Inserisci il token di accesso personale.",
  connectedTitle: "Connesso",
  serverValueLabel: "Server",
  authValueLabel: "Autenticazione",
  authValue: "Token di accesso personale",
  disconnectAction: "Disconnetti",
  quickAddTitle: "Aggiunta rapida",
  quickAddDescription: "Scrivi una durata come nell'app web.",
  quickAddInputLabel: "Voce di tempo",
  quickAddPlaceholder: "2h30m scrittura della proposta",
  quickAddDurationLabel: "Durata",
  quickAddEmpty: "Nessuna durata riconosciuta.",
  quickAddConfidenceLabel: "Affidabilità",
  confidenceHigh: "Alta",
  confidenceMedium: "Controlla prima di salvare",
  confidenceLow: "Da correggere",
};

export const messages: Record<Locale, Messages> = { en, it };

/** Maps a browser language tag (`it-IT`, `en-US`, …) to a supported locale; English is the source. */
export function resolveLocale(language: string | undefined): Locale {
  return language?.toLowerCase().startsWith("it") === true ? "it" : "en";
}
