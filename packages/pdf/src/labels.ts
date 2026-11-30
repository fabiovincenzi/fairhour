/** The text that appears in a timesheet, translated by the document language. */
export interface TimesheetLabels {
  readonly title: string;
  readonly client: string;
  readonly period: string;
  readonly date: string;
  readonly description: string;
  readonly duration: string;
  readonly amount: string;
  readonly total: string;
  readonly logo: string;
  readonly hourShort: string;
  readonly minuteShort: string;
  readonly secondShort: string;
}

const ENGLISH: TimesheetLabels = {
  title: "Timesheet",
  client: "Client",
  period: "Period",
  date: "Date",
  description: "Description",
  duration: "Duration",
  amount: "Amount",
  total: "Total",
  logo: "Logo",
  hourShort: "h",
  minuteShort: "min",
  secondShort: "s",
};

const ITALIAN: TimesheetLabels = {
  title: "Foglio ore",
  client: "Cliente",
  period: "Periodo",
  date: "Data",
  description: "Descrizione",
  duration: "Durata",
  amount: "Importo",
  total: "Totale",
  logo: "Logo",
  hourShort: "h",
  minuteShort: "min",
  secondShort: "s",
};

/**
 * English is the source language and the fallback; Italian is the other supported language.
 * A regional tag such as `it-CH` still selects Italian.
 */
export function labelsForLocale(locale: string): TimesheetLabels {
  const [language] = locale.toLowerCase().split("-");
  return language === "it" ? ITALIAN : ENGLISH;
}
