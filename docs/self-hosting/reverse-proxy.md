# Reverse proxy

Fairhour serves plain HTTP on port `3000` inside its container. A reverse proxy in front of it
terminates TLS, adds the public host name and forwards requests. The examples below all assume:

- the compose file publishes the app on `127.0.0.1:3000` (`APP_PORT=127.0.0.1:3000` in `.env`);
- the public host name is `time.example.com` and it already points at the server;
- `APP_URL=https://time.example.com` is set in `.env`.

Use exactly one proxy. The app already sends security headers (HSTS, a strict Content-Security
Policy, `X-Frame-Options`, …), so the proxy only needs to terminate TLS and forward traffic.

Keep `/api/health` reachable: it is how the container and your monitoring know the database is up.

## Caddy

Caddy obtains and renews certificates automatically. With the app on `127.0.0.1:3000`, a complete
`Caddyfile` is:

```text
time.example.com {
	encode zstd gzip
	reverse_proxy 127.0.0.1:3000
}
```

Run it with `caddy run --config /etc/caddy/Caddyfile` or the official container. Caddy sets
`X-Forwarded-For`, `X-Forwarded-Proto` and `Host`, and handles WebSocket upgrades without extra
configuration.

## Traefik

Traefik can discover the app through Docker labels or a dynamic file. A dynamic file avoids
changing the compose file:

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

Static configuration needs the entry point and the Let's Encrypt resolver:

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

If Traefik runs in a container, `127.0.0.1` is the container itself, not the host. Either give the
Traefik container `network_mode: host`, use `http://host.docker.internal:3000`, or put both
containers on the same Docker network and use the compose service name (`http://app:3000`).

## nginx

nginx needs a certificate first, for example with Certbot:

```bash
sudo certbot certonly --nginx -d time.example.com
```

Then, inside the `http {}` block of `/etc/nginx/nginx.conf` (or a file it includes), keep the
WebSocket upgrade mapping and add the two server blocks:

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

    # Invoices and timesheet exports are small; raise this if you add attachments.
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

Test and reload:

```bash
sudo nginx -t && sudo systemctl reload nginx
```

## Checklist

- `https://time.example.com` loads and the browser shows a valid certificate.
- `https://time.example.com/api/health` returns `200` and `"status":"ok"`.
- Signing in works: the magic link in the email opens the same `https://` host name.
- Only ports `80` and `443` are open to the internet; the app port stays on `127.0.0.1`.
