# bufr.cc

A buffer between Geotag and the NAS at home (David, 17 November 2026). Away
from home, Geotag on the phones and the Mac sends photos here, fast and to a
nearby Cloudflare server; a small container on the NAS fetches them home
every minute. At home, Geotag sends straight to the NAS as before.

Why: the home in Panama is behind the provider's shared address (CGNAT), so
Tailscale reaches the NAS only through its Miami relay, about 0.5 MB/s. An
upload to Cloudflare from Madrid ran at about 2 MB/s. An upload to a web
address is also the one transfer the iPhone finishes by itself, locked or
not, with no notification.

## Stack

- One Cloudflare Worker, `bufr`, on bufr.cc; the GitHub project is webpty/bufr, so Cloudflare names the Worker after it, as with David's other Workers (no domain ending).
- Since 0.2.0 a signed-in page at bufr.cc (David, 17 Nov 2026): React, Vite
  and TypeScript, HeroUI v3 and HeroUI Pro, served by the same Worker with
  Assets and single-page fallback. `/v1/` is the API for keys, `/api/` the
  API for the page, everything else the page (`run_worker_first` sends
  `/v1/*`, `/v2/*` and `/api/*` to the Worker even for a browser). `/v2/` is
  the API for Squeaky 1.0.6 on (0.4.0).
- Clean layout. Worker: `src/domain` (Buffer, overview, sign-in, settings,
  people, model, ports), `src/adapters` (R2, D1, mail, keys), `src/http.ts` (/v1, /v2),
  `src/page.ts` (/api), `src/index.ts`. Page: `web/` (views in `web/views`).
  Shared by both: `shared/` (types, strings). Handlers never touch R2 or D1
  directly.
- Deploys only by a push to `main`, built by Cloudflare. Never `wrangler
  deploy`. Ask David before every push. Raise `version` in package.json in
  the commit that goes out; it shows at the foot of the settings page.

## Bindings

| Binding | What | Name / id |
| --- | --- | --- |
| `PHOTOS` | R2 | `bufr-photos`: `waiting/<id>` (custom metadata: path, sha256, modified, update, sender, added), `state/home.json` (the home's last address), `media/avatars/<user>/<random>` (profile photos), `lists/<id>` (Geotag's sync lists) |
| `DB` | D1 | `bufr-db`, `432e95c6-e3e3-4ea0-80b0-b28d1901fd96` (created 17 Nov 2026, region WEUR) |
| `EMAIL` | send_email | Cloudflare Email Service, codes from `sign-in@bufr.cc` |
| `SIGN_IN_LIMIT` | ratelimit | namespace `1003`, 20 sign-in requests a minute per internet address. 1001 is blucat's, trako's and tracpac's, 1002 geome.cc's: never share one |
| `ASSETS` | the built page | written by the Vite plugin |

Account `db5243138f80078fa690e86952c29d88`. Secrets `KEYS` (the NAS's key
only, since 0.4.0) and `SESSION_SECRET`, set with `npx wrangler secret put <NAME>`; never in
`wrangler.toml`, never printed.

`HEROUI_AUTH_TOKEN` must be a **build** variable on Workers Builds, holding
the **CI/CD token** from https://heroui.pro/dashboard, or the install
fetches nothing and the build stops at `scripts/check-build-env.mjs`.
Locally, install with the token read from `/Users/david/Sites/.env`
(written `KEY = value`, not shell-sourceable: parse it, never echo it).

## The page

- Private: no description, no social card, no copy saying what it is.
  Anybody not signed in sees the sign-in and nothing else.
- Sign-in as on blucat: a six-digit code by mail, typed into HeroUI's
  `InputOTP` with saved-password suggestions stopped. The `users` table is
  the allow-list; an address off it gets exactly the answer one on it gets,
  and a code row is written for it too, so the limits say nothing either.
  Three codes per address per ten minutes, only the newest alive, five
  wrong ones close the address for 15 minutes, and `SIGN_IN_LIMIT` stops a
  burst from one machine first. Codes and session ids are kept only as an
  HMAC with `SESSION_SECRET`; the cookie is `bufr`, HttpOnly, SameSite=Lax,
  90 days. No passkeys.
- Nobody is added from the page. A user row goes in by hand, and only with
  David's yes, like every change to the live database.
- The overview (0.3.0, David, 18 November 2026: "I don't care about
  specific images; graphs, dials, progress, averages, numbers") is a
  dashboard of HeroUI Pro pieces, refreshed every 10 s, for a period chosen
  on a segmented switch (24 hours, 7 days, 30 days, this year, everything;
  remembered in the browser). KPI tiles: waiting now (count, size, line of
  how many waited, grey arrow against the period's start), NAS last checked
  in, copied to the NAS (count, size, arrow against the period before).
  Two dials: average upload and download speed, scaled to the best hour of
  the last 30 days. Time on bufr.cc before the NAS (average, shortest,
  longest, chart). Speed over time. Photos copied: bars per hour, day, week
  or month with the running total, and the all-time total. No photo's name,
  path or sender reaches the page, and never the home's address.
- The Worker sums the records by UTC hour in SQL and puts the hours into
  the reader's own days, weeks and months (`src/domain/calendar.ts`), with
  the time zone the page sends. Waiting counts in the past are worked back
  from now (arrivals and fetches since), so they hold only from 0.3.0 on.
- Settings: two cards, You (photo through a cropper, 512 px JPEG cut in the
  browser; initials when none; name; e-mail shown, not editable; country)
  and Language and time (language, with `language_chosen` set only when
  picked here; date order with live samples; 24-hour clock; time zone).
  One Save with a status line beside it. A photo is kept as soon as it is
  cut, and the old one deleted.
- People (0.4.0, David, 1 December 2026), a third card for the owner only:
  the people who send photos, each named by their user on the NAS, with
  New key and Remove (each asked first in a centred window), and Add person
  (a centred window asking only for the user name on the NAS). A new key is
  shown once, in the window that made it, with Copy, and never again.
  Labels only. API: `GET /api/people`, `POST /api/people {nasUser}` (201
  `{person, key}`; 400 `error.nasUserInvalid`, 409 `error.nasUserTaken`),
  `POST /api/people/<id>/key` (`{person, key}`; every key the person had
  stops working), `DELETE /api/people/<id>` (204); 403 `error.notAllowed`
  for anyone but the owner.
- Three languages: English (British spelling), Spanish, French. Every word
  is in `shared/strings.ts`; the Worker answers the page with a key, never a
  sentence.
- Light and dark: the device's until the switch in the header is pressed,
  then remembered in the browser.

## Keys

- Since 0.4.0 (David, 1 December 2026) bufr.cc alone decides where a
  person's photos land. The people who send are in D1 (migration 0006):
  `people` (id, `nas_user`, unique whatever the case, dates) and
  `person_keys` (the SHA-256 of each key, never the key; the person; a
  `label`). Added, rekeyed and removed on the settings page by the owner.
  A person's `nas_user` is their key's home: v1's "home/..." becomes
  "homes/<nas_user>/...", and v2 puts everything in
  "homes/<nas_user>/Squeaky/".
- The SHA-256, not an HMAC: the keys made before 0.4.0 had to carry over,
  and an HMAC would need the live `SESSION_SECRET`, which cannot be read
  back. The keys are 36 random bytes, so a copy of the database still lets
  nobody in.
- Four sender keys from `KEYS` were carried over with the name they had
  there as `label` ("David's iPhone"), which `/status` answers with and the
  records keep: david, amanda, patrick, gilbert. David's Mac's key was
  dropped at his word (1 December 2026) and its file deleted. A key made on
  the page has no label and goes by the NAS user.
- Claude's own test key, for trying the live API: the person "claude"
  (David, 1 December 2026), key in `/Users/david/Sites/keys/bufr-claude.key`.
  There is no NAS user "claude": a photo sent with it would be fetched into
  `homes/claude/`, so test with `/status` and the lists, never a photo.
- Secret `KEYS`: JSON from the SHA-256 of the NAS's key to `{name, role:
  "fetcher"}`. A sender still listed in it is not let in. Set with
  `npx wrangler secret put KEYS`. The keys made before 0.4.0 are in
  `.keys/` (git-ignored), one file each. Never print one; hand over by
  clipboard.

## API for keys, under /v1/ and /v2/ with `Authorization: Bearer <key>`

No key or an unknown one: 404 with no body, on every path. A refusal is
JSON `{"error": "<sentence>"}` with its status.

### v2, for Squeaky 1.0.6 on (0.4.0): names no NAS folder

- `GET /v2/status`: as v1, plus `person`: the key's user on the NAS, or
  null for a key without one (0.5.0).
- `PUT /v2/photos` (sender): as v1, but `X-Path` (URL-encoded) is inside
  the person's Squeaky folder: `2026.11.17 Ronda/IMG_0001.JPG` is stored
  as `homes/<nas_user>/Squeaky/2026.11.17 Ronda/IMG_0001.JPG`. 400 for an
  absolute path, `.` or `..`, an empty segment (`a//b`, a trailing `/`, an
  empty path), a backslash, a first folder named `~Geotag`, or a path that
  is not readable URL-encoding. 201 with the waiting photo; 422 on a
  fingerprint mismatch; 411 without a size.
- `GET /v2/lists` and `PUT /v2/lists` (sender): `X-Path` is `saved.json` or
  `cameras.json`, kept as `homes/<nas_user>/Squeaky/~Geotag/<name>`, the
  same place v1 phones on Squeaky 1.0.5 use. GET 200 with the JSON or 204
  when none; PUT 204; 400 for any other name or a list that is not a JSON
  object; 413 over 25 MB.
- `GET /v2/shared` and `PUT /v2/shared` (sender, 0.5.0, for Squeaky 1.0.7,
  David, 2 December 2026): one list every sender shares, the cameras'
  offsets by serial number. `X-Path` exactly `cameras.json`, anything else
  400. Kept with the other lists as `shared/cameras.json`, in no home and
  never fetched by the NAS. GET 200 or 204; PUT 204; same checks as lists.
- Anything else under /v2/ is the NAS's no more than anyone's: 403 for a
  fetcher key, 404 for a path v2 does not have.

### v1

- `GET /v1/status`: role, name, waiting count and bytes, `atHome` (this
  caller's address is the one the NAS last fetched from, within 10 min).
- `PUT /v1/photos` (sender): body is the photo; headers `X-Path`
  (URL-encoded, under the volume: `homes/david/Geotag/<day>/<name>`),
  `X-Sha256`, `X-Modified` (ISO), `X-Update: 1` (may replace Geotag's
  earlier copy), `Content-Length`. R2 checks the fingerprint and refuses a
  mismatch (422). The id is the SHA-256 of the path: a photo sent again
  replaces its waiting copy.
- `GET /v1/photos` (fetcher): the waiting list; records the home address.
- `GET /v1/photos/<id>` (fetcher): the photo. `DELETE` once it is on the
  NAS, with `X-Seconds` (how long the fetch took) and `X-Size` (bytes that
  arrived), both optional. The Worker writes `{path, size, seconds, sender,
  added, at}` to the D1 table `fetched`, kept for good, for the overview.
  A failure to write it never fails the DELETE. Before 0.3.0 only the
  newest 200 were kept and `added` was not, so those rows have none.
- Each upload is timed at the Worker, from the request arriving to R2
  having stored it, and written to the D1 table `uploads` (size, seconds,
  sender, at). A failure to write it never fails the upload.
- `GET /v1/lists` and `PUT /v1/lists` (sender), header `X-Path`: Geotag's
  sync lists (0.2.1, David, 18 November 2026: a phone away from home did
  not know what was copied). Only `.../~Geotag/saved.json` and
  `.../~Geotag/cameras.json` under `homes/<user>/`, the phone's `home/`
  made the key's home as for photos. Kept in R2 as `lists/<sha256 of the
  path>`, never under `waiting/`, so the NAS never fetches one. GET answers
  204 when none was written. Geotag merges and writes the whole list back;
  entries are never removed.
- Anything refused before an upload is read is read off first: answering in
  the middle of one drops the connection (seen locally as a 500).

## The NAS container (`nas/`)

- `docker-compose.yml` and `fetch.py`, plus `bufr.env` with `BUFR_KEY=` (git-ignored; not `.env`, which Finder hides and File Station can't pick),
  in `/volume1/docker/bufr` on the Synology DS1525+, started as a project in
  Container Manager. Stock `python:3.13-alpine`, nothing built on the NAS.
  No SSH access to the NAS (David's choice): he sets it up from steps.
- It calls itself `bufr-fetch/0.2` (Cloudflare turns Python's own name away,
  error 1010) and reports each fetch's duration and size on its DELETE.
  Copy the new `fetch.py` to the NAS for the overview to show durations and
  speed; 0.1 still works and its fetches show without them.
- It writes only under `/volume1/homes`; a path elsewhere is refused and
  stays waiting. Each photo: fetched under a hidden name, checked against
  its fingerprint, dated, owned like its folder, then named: its own name,
  or `name_2.ext` when another photo has it, unless it is the same photo
  (left as is) or `update` is set (Geotag's earlier copy, replaced).

## Migrations

`migrations/` is applied by hand, oldest first: `npm run db:local --
migrations/<file>` and `npm run db:remote -- migrations/<file>`. **The remote
one needs David's yes first**, and runs before the push that needs it. D1
refuses `BEGIN` or `COMMIT` in a file.

0001 to 0006 are live. 0006 (`people`, `person_keys`) and the import of
the four sender keys from `KEYS` and Claude's test key (fingerprints only,
never committed) went live on 1 December 2026, at David's yes.

## Testing

- Test the built Worker, never the Vite dev server: `npm run serve` builds
  and runs `dist` through `wrangler dev` on port 8795, with the bufr.cc route
  stripped from dist's copy of the config (left in, wrangler presents the
  Worker as bufr.cc and nothing local reaches it). Local data is in
  `.wrangler/state`, where `npm run db:local` writes too.
- `.dev.vars` holds the test keys (see `test/api-test.mjs`), written with
  single quotes round the JSON (double quotes keep the backslashes and break
  it), and a local `SESSION_SECRET`. The build copies it into `dist/bufr/`,
  which is the copy wrangler reads: build again after changing it.
- `npm test` runs `test/api-test.mjs` (/v1, /v2) and `test/page-test.mjs`
  (/api) against the server on 8795. The page test puts its users in the
  local database through wrangler and takes out everything they leave. The
  test sender is in `.dev.vars`'s KEYS too, which since 0.4.0 lets it in no
  more: both tests put it in D1 as the person "testuser" and take it out.
- Once a test has called the server, write to the local database with
  `sqlLater` (`test/local-db.mjs`), never `sql`: the blocking one holds up
  Node while the server closes the connection fetch keeps open, and the
  next call fails with ECONNRESET.
- Local mail is simulated: the subject (with the code) is in the server's
  output and the text under `dist/bufr/.wrangler/tmp/email/`.
- The NAS script runs against it with `BUFR_URL`, `BUFR_KEY`, `BUFR_ROOT`,
  `BUFR_ALLOWED` and `BUFR_ONCE=1` pointed at a scratch folder.
- Screenshots: headless only, 500 x 1082 for a phone (Chromium will not lay
  out narrower) and a desktop width. This Mac has no Google Chrome; headless
  Vivaldi (the default browser) never answers DevTools, so drive headless
  Brave over DevTools, with a fresh profile and `--remote-allow-origins=*`.

## Gotchas

- `@heroui-pro/react` is imported by subpath (`@heroui-pro/react/kpi`,
  `/widget`, `/line-chart`...): the barrel pulls every Pro component's
  peers. Its charts need `recharts`, a dependency since 0.3.0. Chart
  colours are `--accent`, `--success` and `--warning`: HeroUI's
  `--chart-1` to `--chart-5` are shades of one blue.
- `.kpi` and `.widget` are set to the house corner in `web/index.css`.
- HeroUI's surface is the page's colour in the light theme: `.surface`
  carries a border, set once in `web/index.css`, inside `@layer components`
  like every house override (unlayered CSS beats Tailwind utilities).
- npm 11 blocks install scripts: `allowScripts` in package.json lists the
  ones that must run, HeroUI Pro's among them.

## Workers Builds

- Build command `npm run build`, deploy command left as Cloudflare set it
  (`npx wrangler deploy`, which reads the config the Vite plugin writes).
  With no build command the deploy fails: "The `assets` property ... is
  missing the required `directory` property" (18 November 2026).
- `HEROUI_AUTH_TOKEN` (the CI/CD token) is a build variable there.
