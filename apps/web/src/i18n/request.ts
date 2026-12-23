import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";

import de from "../../messages/de.json";
import en from "../../messages/en.json";
import es from "../../messages/es.json";
import fr from "../../messages/fr.json";
import it from "../../messages/it.json";
import nl from "../../messages/nl.json";
import ptBR from "../../messages/pt-BR.json";
import { defaultLocale, isLocale, localeCookieName, timeZoneCookieName } from "./config";
import { fallbackTimeZone, isValidTimeZone } from "./time-zones";

const messages = { en, it, es, fr, de, nl, "pt-BR": ptBR };

export default getRequestConfig(async () => {
  const cookieStore = await cookies();
  const requestedLocale = cookieStore.get(localeCookieName)?.value;
  const locale = isLocale(requestedLocale) ? requestedLocale : defaultLocale;
  const requestedTimeZone = cookieStore.get(timeZoneCookieName)?.value;
  const timeZone =
    requestedTimeZone !== undefined && isValidTimeZone(requestedTimeZone)
      ? requestedTimeZone
      : fallbackTimeZone;

  return { locale, timeZone, messages: messages[locale] };
});
