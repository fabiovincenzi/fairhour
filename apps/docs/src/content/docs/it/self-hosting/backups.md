---
title: Backup e ripristini
sidebar:
  order: 5
---

Tutto ciò che conta vive nel database PostgreSQL; il container dell'app è stateless e può essere
ricostruito dalla sua immagine. Un backup ha quindi due parti:

1. un **dump coerente del database**;
2. una copia di **`.env`** (e del tuo file compose), così puoi ripristinare gli stessi segreti e
   impostazioni.

Tieni entrambi fuori dal server, cifrati. Perdere `BETTER_AUTH_SECRET` disconnette tutti; perdere
`SHARE_LINK_SECRET` invalida ogni link di condivisione. Nessuno dei due è memorizzato nel database.

## Esegui un backup

L'immagine `postgres` include `pg_dump`, e il container conosce già nome e utente del database, quindi
un dump in formato custom è un solo comando:

```bash
cd /opt/fairhour
docker compose -f docker-compose.prod.yml exec -T postgres \
  sh -c 'pg_dump --format=custom --no-owner --no-privileges -U "$POSTGRES_USER" "$POSTGRES_DB"' \
  > "fairhour-$(date +%F-%H%M).dump"
```

`--format=custom` è compresso e permette a `pg_restore` di selezionare o riordinare gli oggetti;
`--no-owner` e `--no-privileges` rendono il dump portabile su un'altra distribuzione.

Verifica che il file sia completo prima di affidarti ad esso:

```bash
pg_restore --list fairhour-2026-12-07-0200.dump | head
```

Per una copia leggibile da persone, usa `--format=plain` e `psql` per ripristinare.

### Pianificazione e conservazione

Esegui il dump da cron o da un timer, ad esempio ogni notte alle 02:00, e copialo su uno storage su
un'altra macchina. Una semplice rotazione giornaliera/settimanale/mensile conserva l'ultima
settimana, l'ultimo mese e l'ultimo anno:

```text
0 2 * * * cd /opt/fairhour && docker compose -f docker-compose.prod.yml exec -T postgres sh -c 'pg_dump --format=custom --no-owner --no-privileges -U "$POSTGRES_USER" "$POSTGRES_DB"' > "backups/fairhour-$(date +\%F).dump"
```

Cifra prima che lasci l'host (`age`, `gpg` o il tuo strumento di backup) e limita l'accesso a `.env`
e ai backup (`chmod 600`). **Prova un ripristino** regolarmente su un database di riserva; un backup
non verificato non è un backup.

### Snapshot dei volumi

Se il tuo provider fa snapshot dell'intero disco, il volume denominato `postgres-data` è incluso. Uno
snapshot è una buona seconda linea di difesa, ma è legato all'host e alla versione di PostgreSQL.
Preferisci un `pg_dump` logico per aggiornamenti e migrazioni.

## Ripristino

Il ripristino sostituisce i dati correnti, quindi ferma prima l'app e fai un nuovo backup del
database corrente se contiene ancora qualcosa che potresti voler conservare.

```bash
cd /opt/fairhour
docker compose -f docker-compose.prod.yml stop app

docker compose -f docker-compose.prod.yml exec -T postgres \
  sh -c 'pg_restore --clean --if-exists --no-owner --no-privileges -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
  < fairhour-2026-12-07-0200.dump

docker compose -f docker-compose.prod.yml start app
curl -fsS http://127.0.0.1:3000/api/health
```

`--clean --if-exists` elimina gli oggetti presenti nel dump prima di ricrearli, che è ciò che vuoi
quando ripristini sopra un database che ha già lo schema. Se il dump è stato creato con
`--format=plain`, ripristinalo con `psql`:

```bash
docker compose -f docker-compose.prod.yml exec -T postgres \
  sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < fairhour-2026-12-07-0200.sql
```

Per un server completamente nuovo, crea il volume e lascia che il primo avvio inizializzi PostgreSQL,
poi ripristina nel database vuoto e riavvia l'app. Mantieni gli stessi `POSTGRES_USER` e
`POSTGRES_DB` che il dump si aspetta (`fairhour` se non li hai cambiati).

Dopo un ripristino, accedi e controlla una registrazione recente, un'anteprima di fattura e un link
di condivisione. Se hai ripristinato un dump più vecchio ma mantenuto un `BETTER_AUTH_SECRET` più
nuovo, le sessioni funzionano ancora; se hai ripristinato anche un `.env` più vecchio, aspettati che
gli accessi vengano reimpostati.
