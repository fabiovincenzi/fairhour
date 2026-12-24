---
title: Self-hosting
description: Come eseguire una tua istanza di Fairhour con Docker Compose.
sidebar:
  label: Panoramica
  order: 1
---

Fairhour è pensato per essere gestito da te. Un'istanza di produzione è **un container più
PostgreSQL 16**, senza dipendenze da un fornitore di hosting, e nessun dato lascia la tua istanza se
non lo configuri tu: la segnalazione degli errori (un DSN compatibile con Sentry) e il tracing (un
endpoint OpenTelemetry) restano disattivati finché le loro variabili sono vuote.

## Cosa ti serve

- Una macchina con **Docker** e il plugin Compose.
- Un **nome di dominio** e un **reverse proxy** che termina TLS (Caddy, Traefik o nginx; la guida ha
  un esempio funzionante per ciascuno).
- Un **server SMTP**, che invia i link di accesso.
- Facoltativamente, un'app OAuth di Google o GitHub se vuoi quelle opzioni di accesso.

## Installazione in breve

```bash
mkdir -p /opt/fairhour && cd /opt/fairhour
curl -fsSLO https://raw.githubusercontent.com/fabiovincenzi/fairhour/main/docker-compose.prod.yml
curl -fsSL https://raw.githubusercontent.com/fabiovincenzi/fairhour/main/.env.example -o .env
chmod 600 .env
# modifica .env: APP_URL, BETTER_AUTH_SECRET, SHARE_LINK_SECRET, FAIRHOUR_IMAGE, SMTP_*, POSTGRES_PASSWORD
docker compose -f docker-compose.prod.yml up -d
curl -fsS http://127.0.0.1:3000/api/health
```

L'immagine è pubblicata su GitHub Container Registry come `ghcr.io/fabiovincenzi/fairhour` per
`linux/amd64` e `linux/arm64`. È costruita in più fasi, gira come utente non root e porta con sé un
SBOM e la provenienza della build. Fissa un tag di release in `FAIRHOUR_IMAGE` invece di `latest`, e
imposta `MIGRATE_ON_BOOT=true` così le migrazioni del database vengono eseguite all'avvio del server
(il runner serializza le istanze).

La procedura completa, compresi i segreti e il primo accesso, è
[Installare Fairhour](/fairhour/it/self-hosting/installation/).

## Configurazione

Ogni impostazione è una variabile d'ambiente. Il
[riferimento delle variabili d'ambiente](/fairhour/it/self-hosting/environment-variables/) le elenca
tutte con i loro valori predefiniti; è generato da `.env.example`, quindi è sempre aggiornato. Anche
la [referenza dell'ambiente](/fairhour/it/self-hosting/environment/) documenta le variabili di
compose e di runtime. Quelle che devi impostare per un'istanza reale:

| Variabile                             | Cosa impostare                                                        |
| ------------------------------------- | --------------------------------------------------------------------- |
| `APP_URL`                             | L'URL pubblico `https://` della tua istanza, senza barra finale       |
| `DATABASE_URL`                        | La stringa di connessione del tuo database PostgreSQL 16              |
| `BETTER_AUTH_SECRET`                  | Un segreto casuale lungo: generane uno con `openssl rand -base64 32`  |
| `SHARE_LINK_SECRET`                   | Un secondo segreto casuale, per i link firmati dei report             |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM` | Il tuo server di posta, così i link di accesso raggiungono le persone |

Il file compose di produzione collega l'app al servizio `postgres`, quindi `DATABASE_URL` dentro il
container è costruito da `POSTGRES_USER`, `POSTGRES_PASSWORD` e `POSTGRES_DB`. Mantieni stabili i
segreti: cambiare `BETTER_AUTH_SECRET` disconnette tutti, e cambiare `SHARE_LINK_SECRET` invalida
ogni link di condivisione.

## La guida

| Pagina                                                                 | Copre                                                           |
| ---------------------------------------------------------------------- | --------------------------------------------------------------- |
| [Installare Fairhour](/fairhour/it/self-hosting/installation/)         | Prerequisiti, configurazione, primo avvio e primo accesso       |
| [Reverse proxy](/fairhour/it/self-hosting/reverse-proxy/)              | Esempi per Caddy, Traefik e nginx con TLS                       |
| [Email](/fairhour/it/self-hosting/email/)                              | SMTP, consegna, accesso con Google e GitHub                     |
| [Backup](/fairhour/it/self-hosting/backups/)                           | Dump del database, storage fuori dall'host e ripristino provato |
| [Aggiornamenti](/fairhour/it/self-hosting/upgrades/)                   | Nuove release, migrazioni e rollback                            |
| [Risoluzione dei problemi](/fairhour/it/self-hosting/troubleshooting/) | Log, errori 502, container non healthy, email e segreti         |
| [Demo pubblica](/fairhour/it/self-hosting/demo/)                       | Modalità demo, dati predefiniti e reset notturno                |

## Mantenere la sicurezza

- Tieni l'immagine aggiornata e fissa il tag che esegui ([Aggiornamenti](/fairhour/it/self-hosting/upgrades/)).
- Imposta segreti robusti e non riutilizzare mai i segnaposto di `.env.example`.
- Esegui dietro TLS e limita l'accesso al database ([Reverse proxy](/fairhour/it/self-hosting/reverse-proxy/)).
- Esegui regolarmente il backup del database e di `.env`, e prova un ripristino ([Backup](/fairhour/it/self-hosting/backups/)).
- Segnala le vulnerabilità in privato, come descritto nella
  [politica di sicurezza](/fairhour/it/contributing/security/).

## Eseguire una versione modificata

L'app web di Fairhour è distribuita con licenza AGPL-3.0. Se esegui una versione **modificata** per
altre persone, devono poter ottenere il codice sorgente della tua versione. L'app collega il proprio
codice sorgente; punta `SOURCE_CODE_URL` al tuo repository. Vedi il
[riepilogo della licenza](/fairhour/it/license/).
