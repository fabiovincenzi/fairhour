---
title: Risoluzione dei problemi
sidebar:
  order: 7
---

Inizia dallo stato dei due container e dai log dell'app. La maggior parte dei problemi è una
variabile d'ambiente sbagliata o un proxy che non raggiunge l'app.

```bash
cd /opt/fairhour
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs --tail=200 app
docker compose -f docker-compose.prod.yml logs --tail=100 postgres
curl -i http://127.0.0.1:3000/api/health
```

`docker compose ps` mostra `healthy` solo quando l'health check del container passa. `/api/health`
restituisce `200` con `"status":"ok"` quando il database risponde, e `503` con il controllo fallito
altrimenti.

## Il container dell'app si riavvia o non diventa mai healthy

- **Validazione dell'ambiente fallita.** Il processo rifiuta di partire con un messaggio chiaro che
  nomina la variabile. Cause comuni: `APP_URL` non è un URL `http(s)` assoluto; `BETTER_AUTH_SECRET`
  manca, è ancora un segnaposto `replace-me-…` o è più corto di 32 caratteri in produzione;
  `DATABASE_URL` non è un URL `postgres://`; `MIGRATE_ON_BOOT` non è né `true` né `false`.
- **La migrazione è fallita.** Controlla nei log dell'app l'SQL che fallisce. La transazione viene
  annullata e il container continua a riprovare: ripristina il backup pre-aggiornamento e torna
  all'immagine precedente ([Aggiornamenti](/fairhour/it/self-hosting/upgrades/)).
- **La porta è già in uso.** Un altro processo (o un container più vecchio) occupa `APP_PORT`.
  Fermalo o scegli un'altra porta host.
- **Il filesystem è in sola lettura.** Il container di produzione gira in sola lettura tranne `/tmp`.
  Non aggiungere un volume che si aspetta scritture altrove; Next.js scrive la sua cache sotto `/tmp`.
- **Il database non è pronto.** L'app attende l'health check di `postgres`; se PostgreSQL continua a
  riavviarsi, leggi i suoi log e controlla lo spazio su disco e il proprietario del volume.

## `502 Bad Gateway` o `504 Gateway Timeout` dal proxy

- Il proxy punta all'indirizzo sbagliato. Dal punto di vista del proxy l'app è su `127.0.0.1:3000`
  solo quando il proxy gira sull'host (o con networking dell'host). Un proxy in container ha bisogno
  di `host.docker.internal` o di una rete Docker condivisa; vedi
  [Reverse proxy](/fairhour/it/self-hosting/reverse-proxy/).
- La `APP_PORT` in `.env` non corrisponde al `proxy_pass`/`url` nel proxy.
- L'app non è ancora healthy (ad esempio durante le migrazioni). Attendi, poi riprova.
- Il proxy non inoltra `Host`, `X-Forwarded-Proto` o le intestazioni di upgrade WebSocket. Confronta
  la tua configurazione con gli esempi.

## L'health restituisce `503`

Il corpo JSON nomina il controllo fallito, di solito `database`.

- PostgreSQL è spento o si sta ancora avviando:
  `docker compose -f docker-compose.prod.yml logs postgres`.
- La password è sbagliata. `POSTGRES_PASSWORD` è usato solo quando il volume viene **creato la prima
  volta**; cambiarlo in `.env` dopo non cambia la password del ruolo. Aggiorna invece il ruolo, poi
  ricrea l'app:

  ```bash
  docker compose -f docker-compose.prod.yml exec postgres \
    sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "ALTER USER \"$POSTGRES_USER\" WITH PASSWORD '\''new-password'\'';"'
  ```

  Poi imposta lo stesso valore in `POSTGRES_PASSWORD` ed esegui
  `docker compose -f docker-compose.prod.yml up -d --force-recreate app`.

- Il disco è pieno. Libera spazio; PostgreSQL e le migrazioni hanno entrambi bisogno di spazio per
  scrivere.
- Il database non è mai stato migrato: imposta `MIGRATE_ON_BOOT=true` e riavvia, oppure controlla nei
  log dell'app un errore di migrazione.

## L'email di accesso non arriva mai

Vedi [Email](/fairhour/it/self-hosting/email/). La lista breve: `SMTP_HOST`/`SMTP_PORT` sbagliati, un
provider che richiede autenticazione ma `SMTP_USER`/`SMTP_PASSWORD` vuoti, un mittente (`SMTP_FROM`)
il cui dominio non è autenticato (finisce nello spam), o un `APP_URL` sbagliato che produce un link
rotto. L'app registra l'errore SMTP quando l'invio fallisce. Controlla lo spam prima di cambiare
qualcosa.

## Il link magico o il callback OAuth va all'host sbagliato

`APP_URL` deve essere l'URL pubblico `https://` senza barra finale. Dopo averlo cambiato, ricrea
l'app:

```bash
docker compose -f docker-compose.prod.yml up -d --force-recreate app
```

Per OAuth, l'URL di callback registrato con il provider deve corrispondere esattamente:
`${APP_URL}/api/auth/callback/google` o `…/github`, incluso lo schema.

## Tutti sono stati disconnessi o i link di condivisione hanno smesso di funzionare

`BETTER_AUTH_SECRET` firma le sessioni e `SHARE_LINK_SECRET` firma i link di condivisione. Cambiare
uno dei due invalida ciò che ha firmato. Ripristina il valore precedente dal tuo backup di `.env`. Se
i valori sono andati persi, gli utenti devono accedere di nuovo e i link di condivisione esistenti
devono essere rigenerati.

## I limiti di richieste si comportano diversamente con più istanze

`RATE_LIMIT_STORE=memory` mantiene i contatori in ciascun processo, il che è corretto per una sola
istanza. Con più container dell'app dietro il proxy, imposta `RATE_LIMIT_STORE=postgres` così le
istanze condividono i contatori.

## Ancora bloccato

- Controlla la [referenza dell'ambiente](/fairhour/it/self-hosting/environment/) per la variabile che
  hai cambiato.
- Cerca nelle [issue](https://github.com/fabiovincenzi/fairhour/issues) e chiedi nelle
  [discussioni](https://github.com/fabiovincenzi/fairhour/discussions).
- Per un problema di sicurezza, segui la
  [politica di sicurezza](/fairhour/it/contributing/security/) e segnalalo in privato, mai in una
  issue pubblica.

Quando chiedi aiuto, includi la versione di Fairhour (`FAIRHOUR_IMAGE`), l'output di
`docker compose ps`, la risposta dell'health e le righe di log pertinenti. Rimuovi prima il contenuto
di `.env`, i segreti, gli indirizzi email e qualsiasi dato dei tenant.
