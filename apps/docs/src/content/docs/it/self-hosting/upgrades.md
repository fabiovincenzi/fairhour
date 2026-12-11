---
title: Aggiornamenti
sidebar:
  order: 6
---

Fairhour viene distribuito come immagine container versionata. Aggiornare significa puntare
`FAIRHOUR_IMAGE` a una nuova release, scaricarla e ricreare il container dell'app. Il database viene
migrato nello stesso passaggio.

Tieni il tag di release fissato in `.env` e conserva il valore precedente, così il rollback è una
modifica di una riga.

## Prima di aggiornare

1. Leggi le note di rilascio della nuova versione, in particolare le "note di aggiornamento" e le
   eventuali nuove variabili d'ambiente. Confrontale con il tuo `.env` e `.env.example`.
2. **Fai un backup** ([Backup](/fairhour/it/self-hosting/backups/)). Le migrazioni del database sono
   solo in avanti: il modo affidabile per tornare alla versione precedente è un backup fatto prima
   dell'aggiornamento.
3. Annota il tag corrente e conserva localmente l'immagine precedente:

   ```bash
   docker compose -f docker-compose.prod.yml images app
   ```

4. Assicurati che il volume del database abbia spazio libero; un disco pieno durante una migrazione è
   l'aggiornamento fallito più comune.

## Aggiornamento

Modifica `FAIRHOUR_IMAGE` in `/opt/fairhour/.env` con la nuova release ed esegui:

```bash
cd /opt/fairhour
docker compose -f docker-compose.prod.yml pull app
docker compose -f docker-compose.prod.yml up -d
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs -f app
curl -fsS https://time.example.com/api/health
```

Cosa succede:

- `pull` scarica l'immagine per la tua architettura (`linux/amd64` o `linux/arm64`).
- `up -d` ricrea il container `app` perché la sua immagine e il suo ambiente sono cambiati.
  PostgreSQL continua a girare; i suoi dati sono nel volume `postgres-data`.
- All'avvio l'app legge `MIGRATE_ON_BOOT`. Con `MIGRATE_ON_BOOT=true` applica le migrazioni in sospeso
  prima di servire richieste. Il runner delle migrazioni prende un lock advisory di PostgreSQL, quindi
  più istanze che partono insieme applicano ogni migrazione una sola volta.
- L'health check resta `unhealthy` finché il database non è raggiungibile e le migrazioni non sono
  finite; il reverse proxy non dovrebbe instradare traffico prima di allora.

Se esegui più di un'istanza dell'app, aggiornale insieme: le migrazioni sono solo in avanti, quindi
un'istanza più vecchia potrebbe non capire uno schema più nuovo.

## Rollback

Poiché le migrazioni sono solo in avanti, tornare al tag precedente è sicuro solo quando la nuova
release non ha cambiato lo schema.

1. Ferma l'app.
2. Ripristina il backup fatto prima dell'aggiornamento
   ([Backup](/fairhour/it/self-hosting/backups/)).
3. Rimetti `FAIRHOUR_IMAGE` al tag precedente e avvia l'app.

```bash
cd /opt/fairhour
docker compose -f docker-compose.prod.yml stop app
# ripristina il database come descritto in backups.md
# riporta FAIRHOUR_IMAGE alla versione precedente
docker compose -f docker-compose.prod.yml up -d
```

Se ti serve solo l'immagine precedente senza una modifica al database, la copia locale del passaggio
"Prima di aggiornare" fa funzionare lo stesso `up -d` senza scaricare dalla rete.

## Manutenzione

Dopo un aggiornamento riuscito, rimuovi le immagini di cui non hai più bisogno (tieni la precedente
finché la nuova versione non ha girato per qualche giorno):

```bash
docker image prune
```

Non eliminare il volume `postgres-data`. `docker compose down -v` e `docker volume prune` distruggono
i tuoi dati.
