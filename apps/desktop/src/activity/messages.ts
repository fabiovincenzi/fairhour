import type { Locale } from "../i18n/messages";

export interface ActivityMessages {
  readonly title: string;
  readonly description: string;
  readonly toggleLabel: string;
  readonly toggleDescription: string;
  readonly privacyNotice: string;
  readonly collecting: string;
  readonly suggestionsTitle: string;
  readonly empty: string;
  readonly durationLabel: string;
  readonly categoryIde: string;
  readonly categoryDesign: string;
  readonly categoryVideo: string;
  readonly categoryOther: string;
  readonly addAction: string;
  readonly dismissAction: string;
  readonly wipeAction: string;
  readonly wipedStatus: string;
  readonly addedStatus: string;
  readonly dismissedStatus: string;
}

const en: ActivityMessages = {
  title: "Activity suggestions",
  description:
    "Turn your time in work apps into ready-to-confirm time entries without sending your activity anywhere.",
  toggleLabel: "Turn on activity suggestions",
  toggleDescription:
    "Off by default. You can turn it off at any time; nothing below leaves this device.",
  privacyNotice:
    "Fairhour reads only the name of the app in front of you, about once a minute, and only for IDEs, design tools and video editors. Window titles, keystrokes, file names and all other apps are ignored. The activity log stays in local storage on this device and is never uploaded: only a time entry you confirm is meant for your server. Delete everything with one click at any time.",
  collecting: "Collecting the app in front of you. Suggestions appear after a few minutes.",
  suggestionsTitle: "Suggested time entries",
  empty:
    "No suggestions yet. Work in an IDE, design tool or video editor for a few minutes, then come back.",
  durationLabel: "Duration",
  categoryIde: "IDE",
  categoryDesign: "Design",
  categoryVideo: "Video",
  categoryOther: "Other",
  addAction: "Confirm time entry",
  dismissAction: "Dismiss",
  wipeAction: "Delete activity data",
  wipedStatus: "Activity data deleted from this device.",
  addedStatus: "Time entry confirmed.",
  dismissedStatus: "Suggestion dismissed.",
};

const it: ActivityMessages = {
  title: "Suggerimenti di attività",
  description:
    "Trasforma il tempo passato nelle app di lavoro in voci di tempo pronte da confermare, senza inviare la tua attività da nessuna parte.",
  toggleLabel: "Attiva i suggerimenti di attività",
  toggleDescription:
    "Disattivati per impostazione predefinita. Puoi spegnerli quando vuoi; nulla di ciò che segue lascia questo dispositivo.",
  privacyNotice:
    "Fairhour legge solo il nome dell'app davanti a te, circa una volta al minuto, e solo per IDE, strumenti di design ed editor video. Titoli delle finestre, tasti premuti, nomi dei file e tutte le altre app vengono ignorati. Il registro delle attività resta nella memoria locale di questo dispositivo e non viene mai caricato: solo una voce di tempo che confermi è destinata al tuo server. Puoi cancellare tutto con un clic in qualsiasi momento.",
  collecting: "Sto raccogliendo l'app davanti a te. I suggerimenti compaiono dopo qualche minuto.",
  suggestionsTitle: "Voci di tempo suggerite",
  empty:
    "Ancora nessun suggerimento. Lavora in un IDE, in uno strumento di design o in un editor video per qualche minuto, poi torna qui.",
  durationLabel: "Durata",
  categoryIde: "IDE",
  categoryDesign: "Design",
  categoryVideo: "Video",
  categoryOther: "Altro",
  addAction: "Conferma voce di tempo",
  dismissAction: "Ignora",
  wipeAction: "Elimina i dati di attività",
  wipedStatus: "Dati di attività eliminati da questo dispositivo.",
  addedStatus: "Voce di tempo confermata.",
  dismissedStatus: "Suggerimento ignorato.",
};

export const activityMessages: Record<Locale, ActivityMessages> = { en, it };
