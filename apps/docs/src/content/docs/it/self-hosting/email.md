---
title: Email, accesso e OAuth
sidebar:
  order: 4
---

Fairhour non ha password: le persone accedono con un **link magico** inviato per email, oppure con
Google o GitHub quando li configuri. Un server SMTP funzionante è quindi parte di un'installazione
utilizzabile.

## SMTP

Imposta queste variabili in `.env` e riavvia l'app:

| Variabile       | Cosa impostare                                                                                                |
| --------------- | ------------------------------------------------------------------------------------------------------------- |
| `SMTP_HOST`     | Nome host del tuo server SMTP. Non c'è un valore predefinito per la produzione; quello di sviluppo è Mailpit. |
| `SMTP_PORT`     | `465` per TLS implicito, `587` per STARTTLS (la scelta usuale), `25` solo su una rete privata fidata.         |
| `SMTP_USER`     | Nome utente SMTP. Lascia vuoto solo per un relay che non richiede autenticazione.                             |
| `SMTP_PASSWORD` | Password SMTP. Lascia vuoto per un relay senza autenticazione.                                                |
| `SMTP_FROM`     | L'intestazione `From`: `"Fairhour <no-reply@example.com>"`. Usa un dominio che controlli e autentica.         |

Fairhour abilita TLS implicito quando `SMTP_PORT=465`; sulle altre porte usa STARTTLS quando il
server lo offre e altrimenti invia in chiaro. Quest'ultimo caso va bene per Mailpit in sviluppo
(`localhost:1025`) e non deve essere usato su internet.

Dopo aver cambiato le impostazioni di posta, ricrea l'app così legge il nuovo ambiente:

```bash
docker compose -f docker-compose.prod.yml up -d --force-recreate app
```

Prova disconnettendoti e richiedendo un link magico. Controlla i log dell'app per la conversazione con
il server SMTP:

```bash
docker compose -f docker-compose.prod.yml logs -f app
```

## Consegna

Le email di accesso sono transazionali e devono arrivare in fretta. Se i messaggi finiscono nello
spam o spariscono:

1. **Usa un mittente su un dominio autenticato.** `SMTP_FROM` deve usare un dominio i cui record SPF
   e DKIM autorizzano il tuo provider SMTP. Aggiungi anche un record DMARC; inizia con `p=none` e
   stringilo una volta letti i report.
2. **Non inviare da un indirizzo locale.** Il valore predefinito di sviluppo
   `Fairhour <no-reply@fairhour.localhost>` non è recapitabile su internet.
3. **Preferisci un provider transazionale** (o un tuo server di posta ben configurato) a una casella
   personale. Molti host di posta consumer limitano o rifiutano la posta automatica.
4. **Imposta `APP_URL` all'URL pubblico `https://`.** Il link nell'email è assoluto; un `APP_URL`
   sbagliato produce link a `localhost` o in HTTP semplice che falliscono o vengono segnalati.
5. Controlla la cartella spam e i log del provider prima di pensare che la colpa sia di Fairhour.
   L'app registra l'errore SMTP quando l'invio fallisce.

## Accesso OAuth (facoltativo)

Google e GitHub sono abilitati solo quando entrambi i valori di un provider sono impostati:

| Provider | Variabili                                  | URL di callback                       |
| -------- | ------------------------------------------ | ------------------------------------- |
| Google   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | `${APP_URL}/api/auth/callback/google` |
| GitHub   | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | `${APP_URL}/api/auth/callback/github` |

Crea l'app OAuth nella console del provider con l'URL di callback esatto (incluso `https://`), metti
le credenziali in `.env`, ricrea l'app e verifica che il pulsante del provider compaia nella pagina
di accesso. Una discrepanza nello schema, nell'host o nella barra finale compare come errore di
redirect lato provider, non come errore di Fairhour.

L'email con link magico continua a funzionare insieme a OAuth, quindi puoi configurare OAuth più
tardi o per niente.

## Sviluppo: Mailpit

Il file compose di sviluppo (`docker-compose.yml`) avvia Mailpit su SMTP `localhost:1025` e una UI web
su `http://localhost:8025`. Accetta qualsiasi credenziale e non consegna mai la posta. Serve solo per
lo sviluppo locale; il file compose di produzione non lo include.
