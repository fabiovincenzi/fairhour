---
title: Installare Fairhour
sidebar:
  order: 2
---

Questa pagina ti porta da un server vuoto a un'istanza di Fairhour in esecuzione. Il risultato è un
container dell'applicazione più PostgreSQL 16, descritti da `docker-compose.prod.yml`.

Se qualcosa non funziona, inizia dalla
[risoluzione dei problemi](/fairhour/it/self-hosting/troubleshooting/).

## Cosa ti serve

- Un server Linux (o qualsiasi macchina con Docker) con **Docker Engine** e il **plugin Compose**
  (`docker compose version` deve funzionare).
- Circa **1 vCPU, 1 GB di RAM e 10 GB di disco** per un piccolo team; aggiungi disco man mano che
  registrazioni e fatture si accumulano. Il database è l'unica parte con stato.
- Un **nome di dominio** che punta al server, e un reverse proxy che termina TLS. Puoi usare Caddy,
  Traefik o nginx; [Reverse proxy](/fairhour/it/self-hosting/reverse-proxy/) ha un esempio
  funzionante per ciascuno.
- Un **server SMTP**: Fairhour fa accedere le persone con link magici, quindi le email devono essere
  recapitate. [Email](/fairhour/it/self-hosting/email/) spiega le variabili e la consegna.
- HTTPS in uscita per scaricare l'immagine da `ghcr.io` e, se li usi, per raggiungere OAuth di
  Google/GitHub e i tuoi endpoint di osservabilità.

## 1. Ottieni i file di distribuzione

Crea una directory che conterrà il file compose e i segreti, e scarica entrambi i file dal
repository:

```bash
sudo mkdir -p /opt/fairhour
sudo chown "$USER" /opt/fairhour
cd /opt/fairhour
curl -fsSLO https://raw.githubusercontent.com/fabiovincenzi/fairhour/main/docker-compose.prod.yml
curl -fsSL https://raw.githubusercontent.com/fabiovincenzi/fairhour/main/.env.example -o .env
chmod 600 .env
```

Il file compose è piccolo e cambia raramente. Quello che aggiorni è l'immagine, quindi fissala a un
tag di release invece di `latest` (vedi [Aggiornamenti](/fairhour/it/self-hosting/upgrades/)).

## 2. Configura l'istanza

Apri `.env` e imposta, come minimo:

```dotenv
# URL pubblico, senza barra finale. Email, callback OAuth e cookie lo usano.
APP_URL=https://time.example.com

# Due segreti indipendenti. Generane uno ciascuno con `openssl rand -base64 32`.
BETTER_AUTH_SECRET=replace-with-a-real-secret
SHARE_LINK_SECRET=replace-with-another-real-secret

# Fissa un tag di immagine rilasciato invece di `latest`.
FAIRHOUR_IMAGE=ghcr.io/fabiovincenzi/fairhour:0.8.0

# Applica le migrazioni del database in sospeso all'avvio dell'app.
MIGRATE_ON_BOOT=true

# Solo il reverse proxy su questa macchina deve raggiungere l'app. Senza il
# prefisso `127.0.0.1:` la porta viene pubblicata su ogni interfaccia.
APP_PORT=127.0.0.1:3000

# Password del database. Utente e database predefiniti sono `fairhour`.
POSTGRES_PASSWORD=replace-with-a-long-random-password

# Posta in uscita (accesso con link magico).
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=fairhour
SMTP_PASSWORD=replace-with-the-smtp-password
SMTP_FROM="Fairhour <no-reply@example.com>"
```

Note:

- `FAIRHOUR_IMAGE`, `APP_PORT` e `POSTGRES_*` sono variabili di compose e non sono elencate in
  `.env.example`; aggiungile a mano. La
  [referenza dell'ambiente](/fairhour/it/self-hosting/environment/) documenta ogni variabile con il
  suo valore predefinito.
- Non tenere mai i segnaposto `replace-me-…` di `.env.example`: la produzione rifiuta un
  `BETTER_AUTH_SECRET` più corto di 32 caratteri, e qualsiasi segreto segnaposto fa fallire il
  container all'avvio.
- `BETTER_AUTH_SECRET` firma le sessioni: cambiarlo disconnette tutti. `SHARE_LINK_SECRET` firma i
  link di condivisione dei report in sola lettura: cambiarlo invalida ogni link esistente.
- Lascia `SMTP_USER` e `SMTP_PASSWORD` vuoti solo per un relay che non richiede autenticazione.
- L'accesso con Google e GitHub è facoltativo e resta disattivato finché il client id/secret sono
  vuoti. I loro URL di callback sono `${APP_URL}/api/auth/callback/google` e `…/github`.
- La segnalazione degli errori e il tracing restano disattivati finché `SENTRY_DSN` e
  `OTEL_EXPORTER_OTLP_ENDPOINT` sono vuoti. Con questi vuoti, nessun dato lascia il tuo server.

## 3. Avvialo

```bash
cd /opt/fairhour
docker compose -f docker-compose.prod.yml up -d
docker compose -f docker-compose.prod.yml ps
```

Attendi che entrambi i servizi riportino `healthy`. L'app applica le migrazioni in sospeso all'avvio
quando `MIGRATE_ON_BOOT=true`; il runner delle migrazioni prende un lock advisory, quindi avviare più
istanze insieme è sicuro.

Controlla l'app dal server:

```bash
curl -fsS http://127.0.0.1:3000/api/health
```

La risposta è JSON: `200` con `"status":"ok"` quando il database è raggiungibile, `503` altrimenti.
Lo stesso endpoint alimenta l'health check del container, quindi tienilo raggiungibile dal proxy ma
non devi esporlo pubblicamente.

## 4. Metti TLS davanti

Non servire Fairhour in HTTP semplice su internet: i cookie di sessione, i link magici e i callback
OAuth presuppongono l'URL `https://` in `APP_URL`. Configura uno dei proxy in
[Reverse proxy](/fairhour/it/self-hosting/reverse-proxy/), puntalo a `127.0.0.1:3000` (o alla
`APP_PORT` che hai scelto), e verifica che `https://time.example.com/api/health` risponda.

## 5. Primo accesso

Apri `https://time.example.com`, inserisci il tuo indirizzo email e segui il link magico. Il primo
accesso crea un'area di lavoro personale. Se l'email non arriva, leggi
[Email](/fairhour/it/self-hosting/email/) e
[Risoluzione dei problemi](/fairhour/it/self-hosting/troubleshooting/).

## Prossimi passi

- [Reverse proxy](/fairhour/it/self-hosting/reverse-proxy/): esempi per Caddy, Traefik e nginx.
- [Email](/fairhour/it/self-hosting/email/): SMTP, consegna e accesso con OAuth.
- [Backup](/fairhour/it/self-hosting/backups/): una procedura di backup e ripristino provata.
- [Aggiornamenti](/fairhour/it/self-hosting/upgrades/): passare a una nuova release e tornare
  indietro in sicurezza.
- [Risoluzione dei problemi](/fairhour/it/self-hosting/troubleshooting/): cosa controllare quando
  qualcosa fallisce.
- [Referenza dell'ambiente](/fairhour/it/self-hosting/environment/): ogni variabile, con valori
  predefiniti ed esempi.
