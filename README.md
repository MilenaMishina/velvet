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

- **Database** — `src/lib/db.ts`: one `pg` pool on `globalThis`, schema created/migrated idempotently on first use (`sites`, `posts`, `post_views`, `likes`, `gallery_items`, `threads`, `thread_replies`, `users`, `sessions`, `settings`, `scraper_keys`, `scrape_runs`, `ai_providers`, `post_unlocks`, `kiss_ledger`, `arena_queue`, `arena_matches`, `arena_players`, `arena_score_events`, `arena_weekly_payouts`). Default settings are seeded with `ON CONFLICT DO NOTHING`.
- **Accounts** — `src/lib/accounts.ts` + `src/lib/auth.ts`: own users in the `users` table. Passwords use scrypt (`scrypt$<salt>$<hash>`). Accounts imported from the old Supabase project kept their bcrypt hashes and are upgraded to scrypt on their first sign-in. Sessions live in the `sessions` table behind an HTTP-only cookie.
- **Storage** — `src/lib/storage.ts`: SigV4 `PUT`/`GET`/`DELETE` against U3, path-style, no SDK. The bucket is private (Altare currently limits public buckets), so `publicUrlFor()` returns `${NEXT_PUBLIC_SITE_URL}/api/media/<key>` (or `U3_PUBLIC_URL` if set).
- **Media proxy** — `src/app/api/media/[...key]/route.ts`: signs a GET, streams the object from U3, sets long-lived immutable caching. Used for logos, theme background, captured covers and gallery images.
- **Scraping** — `src/lib/scraper/*` with Browserless; key pool in `scraper_keys` (add keys in `/admin → API keys`); runs from `/admin`, from `GET /api/cron/scrape?secret=…`, from the in-process 24 h scheduler, and from `.github/workflows/daily-scrape.yml`.
  - **DesiHub / DesiBabe** use the listing + sitemap + per-post cloud job (`job-code.ts`).
  - **SheeshFans** (`adapter: sheeshfans`): Browserless stealth session warms the origin, reads the KVS video sitemap index (`sitemap/?type=videos&from_links_videos=N`), and stores title, poster, categories, publish date and the site player (`https://sheeshfans.com/embed/{id}`).
  - **ENF CMNF** (`adapter: enfcmnf`): Browserless stealth session warms the origin, reads WordPress REST `/wp-json/wp/v2/posts` in batches, and keeps **only posts whose content contains a `<video>`**. Text-only stories are skipped. Poster, direct MP4 source, categories, tags, date and body text are stored.
  - **EroMe** (`adapter: erome`): Browserless stealth session warms the origin, walks `/explore?page=N` for albums that carry `.album-videos`, opens each `/a/{code}` album, and stores the album title, video posters, direct MP4 URLs and extra photos. EroMe MP4 hosts reject requests without their own Referer, so direct EroMe videos play through `GET /api/video?url=…` (allow-listed to `v\d+.erome.com`, supports Range requests).
  - All scraping and every request to the source sites happen inside Browserless cloud sessions (`/function?stealth=true` for the three newer houses). Nothing scrapes from the local machine or the app server.
- **Boot** — `src/lib/boot.ts` warms the pool, ensures schema, seeds the scraper key and starts the scheduler once per process.

## 3. Pages and routes

Pages: `/` (home), `/s/[siteId]` (house), `/watch/[id]`, `/category/[slug]`, `/search`, `/trending`, `/threads` (community threads; `/gallery` redirects here), `/live`, `/arena` (Velvet Arena games hub), `/arena/jiggle-duel` (Jiggle Duel), `/likes`, `/wallet` (Velvet Kisses wallet), `/maintenance` (operator preview), `/login`, `/signup`, `/admin`, legal pages (`/about`, `/contact`, `/privacy`, `/terms`, `/dmca`, `/2257`), `/random`.

- **Home, house, category and search pages are paginated** — 24 posts per page with numbered prev/next links. Home uses `/?page=N#latest` (page 2 onwards shows only the archive list, no hero/teasers); house pages use `/s/<siteId>?page=N`. There is no infinite scroll. Out-of-range pages clamp to the last page.
- **Random** — `/random` always answers `302` with a relative `Location: /watch/<id>` (never the internal proxy host) and `Cache-Control: no-store` to a random published post (from every house, or one house with `?site=<id>`).
- **Scroll memory** — `ScrollManager` saves the scroll offset per URL in `sessionStorage`: browser Back, the watch page's Back button and reload return to the same spot. Pagination links carry `#latest` / `#posts` so a page change lands on the list.
- **Trending** — `/trending` is a redesigned spotlight board (top 3 hero cards, ranks 4–10 heat list, ranks 11–30 grid). The old "How ranking works" box and ranking explainer line were removed; house chips link to each house's trending sort.
- **Views & likes** — `WatchPlayer` counts a view after 5 seconds of real playback for direct videos and after 5 seconds of visible time for embedded frames (SheeshFans). One view per visitor per post per day (`post_views`). `/api/views` and `/api/likes` run in transactions, verify the post exists, recompute the like count from `likes`, and invalidate the server query cache so cards and watch pages show the new number at once.
- **Threads** — signed-in members start threads and reply on `/threads` and `/threads/[id]` (one optional image per thread, up to 8 MB). `/admin → Threads` edits a thread's title and text, pins/unpins it, hides/publishes it or deletes it with its replies. The old `/gallery` URL redirects to `/threads`.
- **Admin console chrome** — `/admin` has its own top bar and hides the visitor navbar, mobile bottom nav and companion chat.

API routes:

| Route | Purpose |
|---|---|
| `GET /health` | Liveness + DB readiness + published post count. Health check path on Altare. |
| `GET /api/media/[...key]` | Stream an object from the private U3 bucket. |
| `GET/HEAD /api/video?url=…` | Stream an EroMe MP4 with the required Referer and byte-Range passthrough (allow-listed to `v\d+.erome.com`). |
| `/api/auth/login`, `/api/auth/signup`, `/api/auth/logout`, `/api/auth/me` | Member accounts. |
| `/api/likes`, `/api/views` | Likes (signed-in, toggle, transaction + cache invalidation) and view counting (one per visitor/post/day). |
| `/api/threads`, `/api/threads/upload`, `/api/threads/[id]/replies` | Member threads: list, create, attach one image, reply. |
| `GET /api/posts` | Post listing (locked posts never include media URLs). |
| `GET /api/live/rooms` | Live directory feed: `limit` (1–100), `offset`, `country` (ISO-2), `gender=female|all|couple`, `tag` (e.g. `girls/milf`), `sort=popular|viewed|followed`. |
| `/api/arena/queue` | Jiggle Duel live queue: `POST` join, `GET` heartbeat/poll (pairs with a waiting signed-in player, or starts an AI match after 6s), `DELETE` leave. Signed-in only. |
| `POST /api/arena/bot` | Start a Jiggle Duel against the AI rival immediately (guests allowed). |
| `GET/POST /api/arena/match/[id]` | Match state for one player (`token`); `POST { token, score }` submits the running score and finalises the round at 30s. |
| `GET /api/arena/leaderboard` | All-time top duelists, caller's record, live queue count, weekly board (`weekly`, total score across every Arena game with top 3 rewards), and `enabled` (false when the admin hides the public leaderboard). |
| `POST /api/unlock` | Spend Velvet Kisses to unlock a locked post for the signed-in member. |
| `POST /api/chat` | AI companion (uses providers in `ai_providers`). |
| `GET /api/cron/scrape?secret=…` | External scrape trigger. |
| `/api/admin/*` | Admin login, sites, posts, settings, threads (edit/pin/hide/delete), theme background, scraper keys/run, AI providers, users. |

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
- **Gifting:** `/admin → Users` shows each member's balance and has quick −25 / +25 buttons plus an editable `Kisses balance` field (recorded in the ledger).
- **Admin users console (`/admin → Users`):** search and filter accounts; edit display name, email (sign-in), role, Kisses balance and password; suspend or reactivate a member (suspended accounts are signed out everywhere and get HTTP 403 at sign-in); delete an account from the database (sessions, Kisses ledger, unlocks and likes are removed too).
- **Admin bypass:** an admin session cookie or an admin-role account sees all locked content without paying.
- **Deleting a post:** `/admin → Posts → delete` removes the post and its unlocks/likes/views.

## 10. Live rooms (Stripchat)

The `/live` page is a Stripchat-style directory: nothing plays until a visitor chooses a room, and the theatre overlay (HLS via `hls.js`, muted by default, with a slim control bar and "Open on Stripchat") mounts only after a card is clicked. Esc or the close button stops playback and returns to the grid.

- **Directory controls:** room type (All / Girls / Couples & groups), search, sort (Popular now / Most viewed / Most followed), 12 category tags, quick country chips + full country list, HD-only, New, refresh, and Load more with automatic load on scroll. Server component `src/components/live/LiveDirectory.tsx`, shared lists in `src/lib/live-shared.ts`, feed endpoint `GET /api/live/rooms`.
- **Data source:** `https://go.rmhfrtnd.com/api/models?limit=N` (Stripchat public Models API). No key is needed, so the page works out of the box (`src/lib/live.ts`). `getLiveRooms()` maps `country`, `gender`, `tag`, `sort` and `offset` onto the API; `couple` mode filters non-female rooms server-side after an over-fetch because the upstream API only filters `gender=female` reliably.
- **Free API key / token:** create a free affiliate account at **https://stripcash.com/sign-up** (Stripcash is Stripchat's official affiliate program), then open the dashboard → API / ad creatives and copy the API bearer token. Put it in `STRIPCASH_API_TOKEN` on Altare (Deployments → Settings → Variables). Optionally set `live_affiliate_url` in `/admin → Settings → Live` for the "Open on Stripchat" button.
- **Alternative:** a free CrakRevenue account with the Stripchat offer also provides an API token (Promo Tools → API).
- **Note:** `stripchat.com/studio/api` is a Studio/transmitter API key and cannot list models; it is not what this page uses.

## 11. Maintenance mode

`/admin → Settings → Maintenance` saves immediately when the toggle changes. While it is on, visitors see the maintenance screen on every public page; admins still see the site with a banner and a "Preview screen" link to `/maintenance`.

`/admin → Settings → Landing page hero` saves the `hero_enabled` setting (`'1'` / `'0'`) immediately. When it is off, the home hero showcase is skipped and the cards start at the top of the page.

## 12. Velvet Threads

`/threads` replaces the old photo Gallery. Signed-in members start threads from the composer at the top (title, text and one optional image) and reply on each thread page. The feed shows pinned threads first and has Latest / Pinned / Most discussed filters. Admins manage every thread in `/admin → Threads`.

## 13. Velvet Arena — games hub, weekly leaderboard & Jiggle Duel

`/arena` is the games hub: a compact games grid (Jiggle Duel card + reserved slots for the next games), the weekly leaderboard, weekly Kisses rewards, and the all-time top duelists. The old "How a duel works" section is gone. `/arena/jiggle-duel` is the first game.

- **Weekly leaderboard & rewards:** every finished game writes a score row to `arena_score_events` (`game`, `source_id`, `user_id`, `score`, `played_at`, `week_start` = Monday 00:00 UTC of that week). Jiggle Duel uses game id `jiggle-duel`; future games call `arenaRecordScore` / `arenaRecordScoreTx` with their own game id, and the weekly board sums **all games** per player. The top 3 each week win **100 / 50 / 25 Kisses** (`ARENA_WEEKLY_REWARDS` in `arena-shared.ts`).
- **Payout:** when a week closes (Monday 00:00 UTC after Sunday), `settleClosedArenaWeeks()` pays ranks 1–3 via `users.kisses` + `kiss_ledger` and records `arena_weekly_payouts` (idempotent; double settlement cannot happen). Settlement runs from the scheduler tick, on boot, and lazily on Arena/leaderboard reads, so a missed Monday tick still pays when the next visitor arrives.
- **Admin toggle:** `/admin → Settings → Arena leaderboard` switches `arena_leaderboard_enabled` immediately. When off, the weekly board and top-duelists board are hidden on `/arena` and in the Jiggle Duel lobby, and the leaderboard API returns `enabled: false` with empty boards; games and payouts keep working.
- **Jiggle Duel:** copies the interface of the real-skin torso simulator (material, accessories, clothing, physics sliders, Hide/privacy blur) and turns it into a 30-second duel. The Arena link is in the desktop navbar, the mobile bottom nav and the footer.

- **Round:** tap the breasts; every tap that lands during the 30 seconds scores one point. Taps elsewhere show "miss" and do not score. Most taps wins; a tie is a draw.
- **Matchmaking:** a signed-in player joins `POST /api/arena/queue`. The server pairs two waiting signed-in players immediately (Postgres advisory lock; queue rows go stale after 12s). If no live player is found within 6 seconds, the server creates an AI rival match (Nova, Mira, Kiki or Zara). Guests scan for about 4 seconds and then play the AI rival. A signed-in player can also press "Play the AI rival" for an instant AI match.
- **AI rival:** deterministic, human-like tap pattern (`botScoreAt` in `src/lib/arena-shared.ts`, about 135–170 taps per round), computed the same way on server and client. Submitted scores are clamped to 13 taps/second on the server.
- **Real skin:** `src/components/arena/TorsoStage.tsx` (Three.js) renders the real Miyabi torso model (`public/models/miyabi-torso.glb`, 3444 weighted vertices) with the original soft-body simulation (springs, vertex weights, tap / drag / slap gestures) and the original garment fitting (lace bra, sports top) and decoration shapes. The surface uses a custom skin shader instead of jelly: soft skin tones with mottling and pores, subsurface warmth, studio rim lights, areolae and nipples painted in tangent space with feathered edges, Montgomery glands, soft relief and oily highlights, plus heart stickers and crisscross tape. The stage keeps the original torso-only framing. Three skin tones (Real skin, Dewy glow, Bronze), physics sliders (Stiffness, Bounce, Ripple, Size 100–200%) and a privacy blur toggle.
- **Data:** `arena_queue`, `arena_matches`, `arena_players`, `arena_score_events` and `arena_weekly_payouts` (auto-created in `ensureSchema`). Signed-in results update `arena_players` (wins, losses, draws, best score, streak) and the shared score ledger. The Jiggle Duel lobby panel shows the current weekly top 5 (hidden when the admin turns the leaderboard off) and links to the full board on `/arena`.
- **Sound:** short synthesised WebAudio tones (tap, countdown, win/lose), with a mute toggle in the header. Look settings persist in `localStorage` (`velvet:arena:look`).
