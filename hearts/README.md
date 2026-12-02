# Hearts

The hearts on Trackside's updates: tap to heart an update, tap again to take it back. A small Go service with its own
SQLite database, on the comment server (the `remark42` VM) beside Remark42, behind Caddy at
https://comments.olund.ca/hearts/ (see `remark42/compose.yaml` and `remark42/Caddyfile`).

Anyone can heart, without signing in: the browser keeps a random id of its own (`localStorage`), and one heart counts per
update per id.

## API

Caddy strips `/hearts`, so these are the service's own paths.

- `POST /counts`, `{ "slugs": [...], "client": "<id>" }` → `{ "counts": { slug: n }, "mine": [slug, ...] }`: the hearts
  on a page of updates (up to 50), and which ones this browser has hearted. Updates with none are left out of `counts`.
- `GET /challenge?slug=<slug>&client=<id>` → an [ALTCHA](https://altcha.org) proof-of-work challenge, good for 5
  minutes, for that update and that browser only.
- `PUT /<slug>` (heart) and `DELETE /<slug>` (take it back), `{ "client": "<id>", "altcha": "<solved challenge>" }` →
  `{ "count": n, "mine": true|false }`. Doing either twice changes nothing.
- `GET /healthz` → `ok`.

Errors come back as `{ "error": "<a sentence for the reader>" }`.

## Keeping bots out

Nothing can stop every bot: Playwright drives a real browser. These make each heart cost something, make a stream of
them cost more and more, and keep out the cloud servers that bots run on.

- **Proof of work.** Every heart and un-heart needs a freshly solved challenge, signed with `HEARTS_HMAC_KEY` and usable
  once. At the base level it takes about half a second on a phone. Each 10 hearts from one IP in the last hour make it
  10 times harder, up to about a minute.
- **No data centres.** Hearts from the cloud and hosting providers' networks ([X4BNet's list](https://github.com/X4BNet/lists_vpn),
  re-read weekly) get a 403. Apple's [iCloud Private Relay](https://support.apple.com/en-us/102602) exits, which run on
  Cloudflare, Akamai and Fastly, are always allowed.
- **Limits.** 30 hearts or un-hearts a minute per IP, and 5 browsers hearting one update from one IP in a day.
- **Real updates only.** A slug has to be on Trackside: in https://clayton-clipper.olund.ca/sitemap.xml, re-read every 10
  minutes, or when a slug it doesn't know turns up (at most once a minute).
- Trackside itself doesn't offer the heart in a browser that says it's automated (`navigator.webdriver`).

Reading the counts is never blocked.

## Privacy

The IP is kept only as a hash, with a salt that changes every day (UTC), so a hash can't be matched across days. The hash is
blanked after 30 days. Nothing else about the reader is stored.

## Settings (environment)

- `HEARTS_HMAC_KEY` (required, secret): signs the challenges. `openssl rand -hex 32`. In `remark42/hearts.env`,
  which stays off GitHub.
- `DATA_DIR` (`/data`), `ADDR` (`:8080`).
- `ALLOW_ORIGINS` (`https://clayton-clipper.olund.ca,http://localhost:5173`): the sites that may call it.
- `TRUSTED_PROXIES` (the private ranges): whose `X-Forwarded-For` to believe, so Caddy's.
- `SITEMAP_URL`, `DATACENTER_URL`, `RELAY_URL`: the lists above.

## Working on it

- `go test ./...` here.
- `docker compose -f remark42/compose.local.yaml up --build` runs it locally with Caddy and Remark42, at
  http://localhost:8042/hearts/.
- A push to `main` that changes `hearts/` tests it and publishes `ghcr.io/molund/omc5-hearts:latest`
  (`.github/workflows/hearts-image.yml`). On the VM, in `/srv/remark42`:
  `docker compose pull hearts && docker compose up -d hearts`.
