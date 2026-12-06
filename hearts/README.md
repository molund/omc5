# Hearts

The hearts on Trackside's updates: tap to heart an update, tap again to take it back. A small Go service with its own
SQLite database, on the comment server (the `remark42` VM) beside Remark42, behind Caddy at
https://comments.olund.ca/hearts/ (see `remark42/compose.yaml` and `remark42/Caddyfile`).

Anyone can heart, without signing in: the browser keeps a random id of its own (`localStorage`), and one heart counts per
update per id.

It counts unique viewers too (called `views` in the code and the API): an update read in a browser, once per id, when it has been on screen for a moment (Trackside
decides that; see `markSeen` in `src/lib/hearts.js`). Only browsers that ask for them see the counts
(`localStorage.setItem("hearts-views", "true")` in the console on the site, or opening the site once with
`?views=true` where there is no console, on a phone; `?views=false` takes it back) until `PUBLIC_VIEWS=true`.

## API

Kept small, because the VM's free tier counts what it sends out (1 GB a month), not what it receives:

- Every call is a `GET`, or a `POST` with a `text/plain` body (JSON inside), so the browser sends it with no CORS
  preflight (`OPTIONS`) first.
- Answers leave out what the page already knows: the slugs it asked about, and what it asked for.
- Names stay readable (`hearts`, `hearted`, `views`, `heart`, ALTCHA's own `salt`, `number`, `signature`).

Caddy strips `/hearts`, so these are the service's own paths. Sizes are the bodies, for a page of 10 updates.

**The hearts on a page of updates**, one call per page (up to 50 slugs). `hearts` is in the order of `slugs`, and
`hearted` lists the positions in `slugs` that this browser has hearted:

```
POST /counts        {"slugs":["the-clipper-starts-crossing-highway-15","the-clipper-waits-at-the-edge-of-the-steel",...],"client":"3f9c2a1e-..."}
                 ←  {"hearts":[12,4,0,0,7,1,0,3,0,2],"hearted":[0,4]}                                ~50 bytes
```

**A challenge**, fetched when the heart is tapped. ALTCHA's own names, handed to the solver as they are; it's always
SHA-256, so the algorithm is left out. The salt carries its expiry and `for`, a short hash of the update and the
browser, so it can't be used for another update or by another browser:

```
GET /challenge?slug=the-clipper-starts-crossing-highway-15&client=3f9c2a1e-...
                 ←  {"challenge":"0263e884…0df60d76","maxNumber":50000,
                     "salt":"72a8bc18655a2fa8505c78c9?expires=1796224857&for=65a7cc5039b0daf7&",
                     "signature":"fe307aa1…9bdad6ec"}                                              253 bytes
```

**A heart, or taking it back** (`"heart": false`), with the solved challenge: the salt and signature as they came, and the
number found. The challenge itself isn't sent back; the service works it out from the salt and number:

```
POST /the-clipper-starts-crossing-highway-15
                    {"client":"3f9c2a1e-...","heart":true,"number":21596,
                     "salt":"72a8bc18655a2fa8505c78c9?expires=1796224857&for=65a7cc5039b0daf7&","signature":"fe307aa1…"}
                 ←  {"count":13}                                                                     12 bytes
```

Doing either twice changes nothing.

**The unique viewers on a page of updates**, in the same call, when the browser asks for them (`"views":true`) or they're public
(`PUBLIC_VIEWS`). Otherwise the answer has no `views`, so hidden counts cost no egress:

```
POST /counts        {"slugs":[...],"client":"3f9c2a1e-...","views":true}
                 ←  {"hearts":[12,4,0,0,7,1,0,3,0,2],"hearted":[0,4],"views":[85,40,22,...]}             ~80 bytes
```

**Updates read**, sent by the page with `sendBeacon` (only updates it hasn't sent before). The answer is always an empty
`204`, the least the VM can send, whether or not the viewers were counted, so a bot learns nothing from it:

```
POST /seen          {"slugs":["the-clipper-starts-crossing-highway-15",...],"client":"3f9c2a1e-..."}
                 ←  204                                                                                0 bytes
```

**Errors** come back as a sentence for the reader, with the status (400, 403, 404, 429, 500):

```
                 ←  403 {"error":"Hearts can't be added from this network"}
```

`GET /healthz` → `ok`.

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
- Trackside itself sends no hearts from a browser that says it's automated (`navigator.webdriver`).

Reading the counts is never blocked.

A viewer isn't worth a proof of work, so viewers are kept honest more loosely: one per browser per update, none from data
centres or slugs that aren't on Trackside, and at most 5 browsers from one IP for one update in a day. `/seen` doesn't add
to the activity that raises the hearts' proof of work.

## Privacy

The same for hearts and unique viewers: the IP is kept only as a hash, with a salt that changes every day (UTC), so a hash can't be matched across days. The hash is
blanked after 30 days. Nothing else about the reader is stored.

## Settings (environment)

- `HEARTS_HMAC_KEY` (required, secret): signs the challenges. `openssl rand -hex 32`. In `remark42/hearts.env`,
  which stays off GitHub.
- `DATA_DIR` (`/data`), `ADDR` (`:8080`).
- `ALLOW_ORIGINS` (`https://clayton-clipper.olund.ca,http://localhost:5173`): the sites that may call it.
- `PUBLIC_VIEWS` (`false`): `true` sends the unique viewers to every reader, not only to browsers that ask for them. In
  `remark42/hearts.env`; `docker compose up -d hearts` after changing it.
- `TRUSTED_PROXIES` (the private ranges): whose `X-Forwarded-For` to believe, so Caddy's.
- `SITEMAP_URL`, `DATACENTER_URL`, `RELAY_URL`: the lists above.

## Working on it

- `go test ./...` here.
- `docker compose -f remark42/compose.local.yaml up --build` runs it locally with Caddy and Remark42, at
  http://localhost:8042/hearts/.
- A push to `main` that changes `hearts/` tests it and publishes `ghcr.io/molund/omc5-hearts:latest`
  (`.github/workflows/hearts-image.yml`). On the VM, in `/srv/remark42`:
  `docker compose pull hearts && docker compose up -d hearts`.
