# Email, sign-in and OAuth

Fairhour has no passwords: people sign in with a **magic link** sent by email, or with Google or
GitHub when you configure them. A working SMTP server is therefore part of a usable installation.

## SMTP

Set these in `.env` and restart the app:

| Variable        | What to set                                                                                            |
| --------------- | ------------------------------------------------------------------------------------------------------ |
| `SMTP_HOST`     | Host name of your SMTP server. There is no default for production; the development default is Mailpit. |
| `SMTP_PORT`     | `465` for implicit TLS, `587` for STARTTLS (the usual choice), `25` only on a trusted private network. |
| `SMTP_USER`     | SMTP username. Leave empty only for a relay that needs no authentication.                              |
| `SMTP_PASSWORD` | SMTP password. Leave empty for an unauthenticated relay.                                               |
| `SMTP_FROM`     | The `From` header: `"Fairhour <no-reply@example.com>"`. Use a domain you control and authenticate.     |

Fairhour enables implicit TLS when `SMTP_PORT=465`; on other ports it uses STARTTLS when the server
offers it and otherwise sends in clear text. That last case is fine for Mailpit in development
(`localhost:1025`) and must not be used across the internet.

After changing mail settings, recreate the app so it reads the new environment:

```bash
docker compose -f docker-compose.prod.yml up -d --force-recreate app
```

Test by signing out and requesting a magic link. Check the app logs for the conversation with the
SMTP server:

```bash
docker compose -f docker-compose.prod.yml logs -f app
```

## Deliverability

Sign-in mail is transactional and must arrive quickly. If messages land in spam or disappear:

1. **Use a sender on an authenticated domain.** `SMTP_FROM` must use a domain whose SPF and DKIM
   records authorize your SMTP provider. Add a DMARC record as well; start with `p=none` and
   tighten it once you read the reports.
2. **Do not send as a local address.** The development default
   `Fairhour <no-reply@fairhour.localhost>` is not deliverable on the internet.
3. **Prefer a transactional provider** (or your own well-configured mail server) over a personal
   mailbox. Many consumer mail hosts throttle or reject automated mail.
4. **Set `APP_URL` to the public `https://` URL.** The link in the email is absolute; a wrong
   `APP_URL` produces links to `localhost` or plain HTTP that either fail or are flagged.
5. Check the spam folder and the provider's logs before assuming Fairhour is at fault. The app logs
   the SMTP error when sending fails.

## OAuth sign-in (optional)

Google and GitHub are enabled only when both values of a provider are set:

| Provider | Variables                                  | Callback URL                          |
| -------- | ------------------------------------------ | ------------------------------------- |
| Google   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | `${APP_URL}/api/auth/callback/google` |
| GitHub   | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | `${APP_URL}/api/auth/callback/github` |

Create the OAuth app in the provider's console with the exact callback URL (including `https://`),
put the credentials in `.env`, recreate the app, and check that the provider's button appears on the
sign-in page. A mismatch in scheme, host or trailing slash shows up as a provider-side redirect
error, not as a Fairhour error.

Magic-link email keeps working alongside OAuth, so you can configure OAuth later or not at all.

## Development: Mailpit

The development compose file (`docker-compose.yml`) starts Mailpit on SMTP `localhost:1025` and a web
UI on `http://localhost:8025`. It accepts any credentials and never delivers mail. It is only for
local development; the production compose file does not include it.
