# Velvet — adult video index (Next.js 14 + Altare Postgres + Altare U3)

Velvet is a multi-house adult video index. It indexes partner sites ("houses"),
stores post metadata in **Altare Postgres**, serves images/media stored in
**Altare U3** through the app at `/api/media/<key>`, and keeps posts fresh with a
**Browserless cloud scraper** plus a 24 h in-process scheduler. Videos play from
the publisher's own CDN / embedded player.

- **Live URL:** https://velvet.go.altare.global
- **Repo:** `https://github.com/MilenaMishina/velvet` (branch `main`)
- **Hosting:** Altare App Hosting (server `velvet`, region Dallas `us-dal03`). Every push to `main` auto-builds and deploys.
- **Stack:** Next.js 14 (App Router, TypeScript, Tailwind), `pg` (Postgres), own accounts (`scrypt` + `bcryptjs`), U3 S3-compatible storage (SigV4 via `node:crypto`), Browserless `/function`.

Secrets live only in the git-ignored `.env.local` and `CREDENTIALS.local.md`.
Do not put real values in this file or in commits.

---

## 1. Environment variables

Set these on the Altare app (Deployments → Settings → Variables) and in `.env.local`
for local dev. See `.env.example`.

| Variable | What it does |
|---|---|
| `DATABASE_URL` | Altare Postgres connection URL (`...?sslmode=require`). `src/lib/db.ts` drops `sslmode` and uses TLS with `rejectUnauthorized:false` (Altare's DB cert is self-signed). |
| `ADMIN_PASSWORD` | Password for the `/admin` operator console. |
| `CRON_SECRET` | Secret for `GET /api/cron/scrape?secret=…`. |
| `BROWSERLESS_BASE_URL` | Browserless endpoint (default `https://production-sfo.browserless.io`). |
| `BROWSERLESS_TIMEOUT_MS` | Scraper timeout per session (default `110000`). |
| `BROWSERLESS_SEED_KEY` | First Browserless key, seeded into `scraper_keys` on first boot. |
| `S3_ENDPOINT` | `https://u3.altare.global` (path-style). |
| `S3_REGION` | `auto`. |
| `S3_BUCKET` | `velvet`. |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | U3 access key. |
| `U3_PUBLIC_URL` | Optional public bucket base. Leave empty: files are served by `/api/media/<key>`. |
| `NEXT_PUBLIC_SITE_URL` | `https://velvet.go.altare.global` (inlined at build time). |
| `NEXT_PUBLIC_SITE_NAME` | `Velvet`. |
| `GITHUB_TOKEN` | Deploy helper only (`scripts/deploy.mjs`). Not needed on Altare. |
| `STRIPCASH_API_TOKEN` | Optional. Bearer token from a free Stripcash affiliate account for the Stripchat Models API. The Live page already works without it. |
| `STRIPCASH_API_BASE` | Optional override for the Stripchat Models API base (default `https://go.rmhfrtnd.com/api/models`). |

Only `NEXT_PUBLIC_*` values reach the browser. Everything else is server-only.

## 2. Architecture

- **Database** — `src/lib/db.ts`: one `pg` pool on `globalThis`, schema created/migrated idempotently on first use (`sites`, `posts`, `post_views`, `likes`, `gallery_items`, `users`, `sessions`, `settings`, `scraper_keys`, `scrape_runs`, `ai_providers`, `post_unlocks`, `kiss_ledger`). Default settings are seeded with `ON CONFLICT DO NOTHING`.
- **Accounts** — `src/lib/accounts.ts` + `src/lib/auth.ts`: own users in the `users` table. Passwords use scrypt (`scrypt$<salt>$<hash>`). Accounts imported from the old Supabase project kept their bcrypt hashes and are upgraded to scrypt on their first sign-in. Sessions live in the `sessions` table behind an HTTP-only cookie.
- **Storage** — `src/lib/storage.ts`: SigV4 `PUT`/`GET`/`DELETE` against U3, path-style, no SDK. The bucket is private (Altare currently limits public buckets), so `publicUrlFor()` returns `${NEXT_PUBLIC_SITE_URL}/api/media/<key>` (or `U3_PUBLIC_URL` if set).
- **Media proxy** — `src/app/api/media/[...key]/route.ts`: signs a GET, streams the object from U3, sets long-lived immutable caching. Used for logos, theme background, captured covers and gallery images.
- **Scraping** — `src/lib/scraper/*` with Browserless; key pool in `scraper_keys` (add keys in `/admin → API keys`); runs from `/admin`, from `GET /api/cron/scrape?secret=…`, from the in-process 24 h scheduler, and from `.github/workflows/daily-scrape.yml`.
- **Boot** — `src/lib/boot.ts` warms the pool, ensures schema, seeds the scraper key and starts the scheduler once per process.

## 3. Pages and routes

Pages: `/` (home), `/s/[siteId]` (house), `/watch/[id]`, `/category/[slug]`, `/search`, `/trending`, `/gallery`, `/live`, `/likes`, `/wallet` (Velvet Kisses wallet), `/maintenance` (operator preview), `/login`, `/signup`, `/admin`, legal pages (`/about`, `/contact`, `/privacy`, `/terms`, `/dmca`, `/2257`), `/random`.

API routes:

| Route | Purpose |
|---|---|
| `GET /health` | Liveness + DB readiness + published post count. Health check path on Altare. |
| `GET /api/media/[...key]` | Stream an object from the private U3 bucket. |
| `/api/auth/login`, `/api/auth/signup`, `/api/auth/logout`, `/api/auth/me` | Member accounts. |
| `/api/likes`, `/api/views` | Likes and view counting. |
| `GET /api/posts` | Post listing (locked posts never include media URLs). |
| `POST /api/unlock` | Spend Velvet Kisses to unlock a locked post for the signed-in member. |
| `POST /api/chat` | AI companion (uses providers in `ai_providers`). |
| `GET /api/cron/scrape?secret=…` | External scrape trigger. |
| `/api/admin/*` | Admin login, sites, posts, settings, gallery, theme background, scraper keys/run, AI providers, users. |

## 4. Local development

```bash
npm ci
npm run dev            # http://127.0.0.1:3000, uses .env.local
npx tsc --noEmit       # typecheck
npm run build          # production build
npm run start          # node scripts/start.mjs → next start -H 0.0.0.0 -p $PORT
```

Copy `.env.example` to `.env.local` and fill the values (or reuse the existing
`.env.local`). `npm run start` listens on `0.0.0.0:$PORT` (default 3000), which
is what Altare calls.

## 5. Deploy

Altare auto-deploys every push to `main`:

```bash
git add -A && git commit -m "…"
node scripts/deploy.mjs     # pushes main with GITHUB_TOKEN, then waits for /health 200
node scripts/deploy.mjs --wait-only   # only wait for /health
```

If `/health` does not return 200 within the wait window, open Altare →
Deployments → build log for the server `velvet`.

## 6. Repo layout

```
src/app/            pages + API routes (App Router)
src/components/     UI (layout, admin, showcase, chat)
src/lib/            db, env, auth, accounts, storage, admin, boot, scraper/*
scripts/            start.mjs (Altare start), deploy.mjs (push + health), seed-import.mjs
.github/workflows/  daily-scrape.yml (scheduled scrape ping)
public/             static assets
seed-data/          raw scrape exports (git-ignored, local only)
.tmp/               scratch (git-ignored)
```

## 7. Data migration (done, one-time)

The site moved from BotKeep + Supabase (Postgres/Auth/Storage) to Altare:

- **Postgres:** all tables copied to Altare Postgres, including `users` (bcrypt hash kept), `settings`, `scraper_keys`, `scrape_runs`.
- **Storage:** objects from the Supabase buckets were copied to U3 under `logos/`, `theme-bg/`, `covers/`, `gallery/`. Old `sites.logo_url` values were rewritten to `https://velvet.go.altare.global/api/media/logos/<id>.png`.
- **Auth:** the Supabase account (`spirit@theboys.cyou`, role admin) now signs in through `users`.
- **Legacy:** the old Supabase project and BotKeep workload are no longer used by the app. Nothing in `src/` imports Supabase; `src/lib/supabase.ts` and `scripts/botkeep-boot.mjs` were removed.

## 8. Notes and gotchas

- **Private U3 bucket:** toggling a bucket public is currently refused by Altare ("No more public buckets can be opened right now"). That is why images go through `/api/media/<key>`. If a public bucket becomes available, set `U3_PUBLIC_URL` to its base URL and rebuild — no code change is needed.
- **TLS:** keep `ssl: { rejectUnauthorized: false }` for the DB; Altare's database certificate is self-signed.
- **`NEXT_PUBLIC_*` is baked at build time.** Change `NEXT_PUBLIC_SITE_URL` on Altare only together with a redeploy.
- **Scraper keys** are stored in `scraper_keys` (not env); add more Browserless keys in `/admin → API keys`.
- **Seed import:** `node scripts/seed-import.mjs` loads `seed-data/desihub/export` and `seed-data/desibabe/export` into the database (idempotent). `seed-data/` is local-only and git-ignored.

## 9. Velvet Kisses (in-app currency)

Velvet Kisses are the in-app currency. The icon is `src/components/KissIcon.tsx`.

- **Balance and history:** `users.kisses` + `kiss_ledger`; logic in `src/lib/wallet.ts`.
- **Signup bonus:** setting `welcome_kisses` (default `25`) is granted on signup with ledger reason "Welcome bonus".
- **Locking a post:** `/admin → Posts → Lock` sets `locked = true` and `price` (Kisses, 1–100000). Locked posts show a blurred cover and never send media URLs to visitors; the watch page shows the paywall (`Paywall.tsx`).
- **Unlocking:** a signed-in member pays the price once (`POST /api/unlock`). `post_unlocks` keeps it unlocked for that account permanently. Members see locked posts in `/wallet` under "Your unlocked posts".
- **Gifting:** `/admin → Users → Kisses` adds or deducts Kisses (recorded in the ledger).
- **Admin bypass:** an admin session cookie or an admin-role account sees all locked content without paying.
- **Deleting a post:** `/admin → Posts → delete` removes the post and its unlocks/likes/views.

## 10. Live rooms (Stripchat)

The `/live` page shows live Stripchat rooms with an HLS player (`hls.js`, muted by default).

- **Data source:** `https://go.rmhfrtnd.com/api/models?limit=N` (Stripchat public Models API). No key is needed, so the page works out of the box (`src/lib/live.ts`).
- **Free API key / token:** create a free affiliate account at **https://stripcash.com/sign-up** (Stripcash is Stripchat's official affiliate program), then open the dashboard → API / ad creatives and copy the API bearer token. Put it in `STRIPCASH_API_TOKEN` on Altare (Deployments → Settings → Variables). Optionally set `live_affiliate_url` in `/admin → Settings → Live` for the "Open on Stripchat" button.
- **Alternative:** a free CrakRevenue account with the Stripchat offer also provides an API token (Promo Tools → API).
- **Note:** `stripchat.com/studio/api` is a Studio/transmitter API key and cannot list models; it is not what this page uses.

## 11. Maintenance mode

`/admin → Settings → Maintenance` saves immediately when the toggle changes. While it is on, visitors see the maintenance screen on every public page; admins still see the site with a banner and a "Preview screen" link to `/maintenance`.
