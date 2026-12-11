---
title: Reverse proxy
sidebar:
  order: 3
---

Fairhour serve HTTP semplice sulla porta `3000` all'interno del suo container. Un reverse proxy
davanti a esso termina TLS, aggiunge il nome host pubblico e inoltra le richieste. Gli esempi sotto
presuppongono tutti che:

- il file compose pubblichi l'app su `127.0.0.1:3000` (`APP_PORT=127.0.0.1:3000` in `.env`);
- il nome host pubblico sia `time.example.com` e punti già al server;
- `APP_URL=https://time.example.com` sia impostato in `.env`.

Usa esattamente un proxy. L'app invia già le intestazioni di sicurezza (HSTS, una Content-Security
Policy rigorosa, `X-Frame-Options`, …), quindi il proxy deve solo terminare TLS e inoltrare il
traffico.

Tieni raggiungibile `/api/health`: è così che il container e il tuo monitoraggio sanno che il
database è attivo.

## Caddy

Caddy ottiene e rinnova i certificati automaticamente. Con l'app su `127.0.0.1:3000`, un `Caddyfile`
completo è:

```text
time.example.com {
	encode zstd gzip
	reverse_proxy 127.0.0.1:3000
}
```

Eseguilo con `caddy run --config /etc/caddy/Caddyfile` o con il container ufficiale. Caddy imposta
`X-Forwarded-For`, `X-Forwarded-Proto` e `Host`, e gestisce gli upgrade WebSocket senza
configurazione aggiuntiva.

## Traefik

Traefik può scoprire l'app tramite le etichette Docker o un file dinamico. Un file dinamico evita di
modificare il file compose:

```yaml
# /etc/traefik/dynamic/fairhour.yml
http:
  routers:
    fairhour:
      rule: Host(`time.example.com`)
      entryPoints:
        - websecure
      tls:
        certResolver: letsencrypt
      service: fairhour
  services:
    fairhour:
      loadBalancer:
        servers:
          - url: http://127.0.0.1:3000
```

La configurazione statica ha bisogno dell'entry point e del resolver Let's Encrypt:

```yaml
# /etc/traefik/traefik.yml
entryPoints:
  web:
    address: ":80"
  websecure:
    address: ":443"
certificatesResolvers:
  letsencrypt:
    acme:
      email: you@example.com
      storage: /etc/traefik/acme.json
      httpChallenge:
        entryPoint: web
```

Se Traefik gira in un container, `127.0.0.1` è il container stesso, non l'host. Dai al container
Traefik `network_mode: host`, usa `http://host.docker.internal:3000`, oppure metti entrambi i
container sulla stessa rete Docker e usa il nome del servizio compose (`http://app:3000`).

## nginx

nginx ha bisogno prima di un certificato, ad esempio con Certbot:

```bash
sudo certbot certonly --nginx -d time.example.com
```

Poi, dentro il blocco `http {}` di `/etc/nginx/nginx.conf` (o di un file che include), mantieni la
mappatura per l'upgrade WebSocket e aggiungi i due blocchi server:

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    listen 80;
    server_name time.example.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    http2 on;
    server_name time.example.com;

    ssl_certificate     /etc/letsencrypt/live/time.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/time.example.com/privkey.pem;

    # Fatture ed esportazioni dei fogli ore sono piccole; aumenta questo valore se aggiungi allegati.
    client_max_body_size 10m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_read_timeout 60s;
    }
}
```

Verifica e ricarica:

```bash
sudo nginx -t && sudo systemctl reload nginx
```

## Lista di controllo

- `https://time.example.com` si carica e il browser mostra un certificato valido.
- `https://time.example.com/api/health` restituisce `200` e `"status":"ok"`.
- L'accesso funziona: il link magico nell'email apre lo stesso nome host `https://`.
- Solo le porte `80` e `443` sono aperte verso internet; la porta dell'app resta su `127.0.0.1`.
