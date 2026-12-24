# Velvet — adult video index (Next.js 14 + Postgres/Supabase + Browserless cloud scrapers)

Velvet is a multi-house adult video index. It indexes partner sites ("houses"), stores post metadata in **Supabase Postgres**, renders a fast dark "After Hours" frontend, and keeps everything fresh with a **Browserless cloud scraper** + a 24 h in-process scheduler. Nothing is re-hosted: video plays from the publisher's own CDN / embedded player, images load straight from the source CDN or Supabase Storage.

- **Live URL:** https://velvet.bot-keep.xyz (BotKeep workload `velvet`)
- **Repo:** `https://github.com/MilenaMishina/velvet` (branch `main`)
- **Current houses:** `desihub` (desihub.sh) and `desibabe` (desibabe.co) — 8,071 published posts / ~15K videos + galleries
- **Stack:** Next.js 14 (App Router, TypeScript, Tailwind), `pg` (Postgres), Supabase Auth + Storage, Browserless `/function`, no local browser at all

---

## 1. Credentials — where they live (NOT in this file)

> ⚠️ This README is committed to a **public** GitHub repo. No real secrets are written here.
> Every credential the project needs is in the two **git-ignored** files inside this folder (`XXX/`):

| File | Contents |
|---|---|
| **`.env.local`** | Every env var, ready for local dev and for the deploy script: Supabase URL/keys, `DATABASE_URL` (pooler), `ADMIN_PASSWORD`, `CRON_SECRET`, `BROWSERLESS_SEED_KEY`, bucket names, `NEXT_PUBLIC_*`, `BOTKEEP_API_KEY`, `BOTKEEP_WORKLOAD_ID`, `GITHUB_TOKEN`, `BOTKEEP_API_URL` |
| **`CREDENTIALS.local.md`** | The same values in human-readable form + BotKeep workload ID, GitHub PAT, Supabase project/pooler details, DB password, existing admin account, Browserless endpoint, misc local paths |

Both are listed in `.gitignore` (`/.env.local`, `/CREDENTIALS.local.md`) — **never commit them**. The same values as `.env.local` are already set on the BotKeep workload (secrets are stored write-only there).

Env vars the app actually reads (see `src/lib/env.ts`):

| Var | Purpose |
|---|---|
| `DATABASE_URL` | Supabase Postgres via IPv4 pooler: `postgresql://postgres.wcludlwsghrqlhnjriee:<url-encoded-pw>@aws-1-us-west-2.pooler.supabase.com:5432/postgres` (direct `db.<ref>.supabase.co` is IPv6-only — don't use it) |
| `SUPABASE_URL` / `SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_SECRET_KEY` | Auth admin API + Storage (secret key is server-only) |
| `SUPABASE_GALLERY_BUCKET` (`velvet-gallery`) / `SUPABASE_COVERS_BUCKET` (`velvet-covers`) | Public Storage buckets |
| `ADMIN_PASSWORD` | `/admin` console login (HMAC cookie) |
| `CRON_SECRET` | `GET /api/cron/scrape?secret=…` |
| `BROWSERLESS_SEED_KEY` | First-boot seed for the `scraper_keys` pool |
| `BROWSERLESS_BASE_URL` (default `https://production-sfo.browserless.io`), `BROWSERLESS_TIMEOUT_MS` (110000) | Browserless cloud |
| `NEXT_PUBLIC_SITE_URL` / `NEXT_PUBLIC_SITE_NAME` | Inlined at build time → changing them forces a rebuild on boot |

Deploy-only (read by `scripts/deploy.mjs`, not by the app): `BOTKEEP_API_KEY`, `BOTKEEP_WORKLOAD_ID`, `GITHUB_TOKEN`, `BOTKEEP_API_URL`.

---

## 2. How it works — architecture at a glance

```
Browser (visitor)
   │  Next.js 14 App Router (node runtime, every page is dynamic: force-dynamic)
   ▼
src/app/*        pages + route handlers
src/lib/queries.ts  all page data reads (TTL-cached, see §2.2)
src/lib/db.ts    pg pool (global singleton) + idempotent schema/migrations + settings + caches
   │
   ├─► Supabase Postgres (pooler, ~360 ms/query)   ← catalogue, users' likes/views/sessions, settings, keys
   ├─► Supabase Auth (admin API)                  ← accounts (email/password)
   ├─► Supabase Storage (public buckets)          ← gallery uploads, theme background, logos
   └─► Browserless cloud /function                ← scraping (inside a remote Chrome)
```

### 2.1 Pages / routes

| Route | What it does |
|---|---|
| `/` | Home: **HeroFX** stage with the **live 3D host** (three-vrm VRM avatar + CC0 hand-keyed motion pack: breathes, blinks, follows the cursor, clickable body zones, hold & drag to bend back/forward/sideways, idle antics, lipsync when the chat replies) + aurora/parallax decor, rotating tagline, stats → houses grid (`SiteCard`s) → Trending today rail → Pinned shelf → Gallery teaser → Live teaser → endless "Fresh uploads" (`PostFeed`) |
| `/s/[siteId]` | House page: banner (logo, accent, stats, last scrape), "Hot on <house>" rail, sort chips (newest / trending / viewed / liked / oldest), endless grid of only that site's posts |
| `/watch/[id]` | Watch page. Video posts: native `<video>` for direct mp4, iframe player for other embeds, per-video switcher for multi-video posts, extra photos grid when the post is "mixed" (videos + photos). Gallery posts: `PhotoGallery` grid + lightbox + like button. Related posts rail. |
| `/trending` | Top-30 board ranked by 24 h engagement |
| `/gallery` | Admin-uploaded gallery photos (`gallery_items`) |
| `/live` | "Velvet Live — in progress" teaser (copy in settings) |
| `/search`, `/category/[slug]`, `/likes`, `/random` | Search (title/desc/categories), tag pages, liked posts (signed-in), random redirect |
| `/login`, `/signup` | Account pages (Supabase Auth) |
| `/admin` | Operator console — password gated (`ADMIN_PASSWORD`), sidebar with 9 sections (see §2.6) |
| `/health` | Liveness + DB check (`{status, posts, uptimeSeconds}`) |
| `/(legal)/*` | about, terms, privacy, dmca, 2257, contact |
| API | `/api/posts` (feed JSON), `/api/views` (POST view beacon), `/api/likes` (POST toggle, signed-in only), `/api/chat` (AI companion), `/api/auth/{login,signup,logout,me}`, `/api/cron/scrape?secret=`, `/api/admin/*` (login/logout, scraper/run, scraper/keys[/id], sites, gallery, posts, users, settings, ai, theme-bg) |

### 2.2 Data layer (`src/lib/db.ts`, `src/lib/queries.ts`)

- **Connection:** `pg.Pool` on `globalThis`, max 6, SSL `rejectUnauthorized:false`, keep-alive, idle 5 min. `warmPool(5)` opens 5 parallel connections at boot + a 4-min `SELECT 1` keep-alive, because a fresh TLS connection to the Supabase pooler takes **~2.2 s** and each query round-trip **~360 ms** from a dev machine (~1.3 s from BotKeep's host — the network floor there).
- **Schema:** created/migrated idempotently on first `ensureSchema()` (multi-statement `CREATE TABLE IF NOT EXISTS …` + batched `ALTER TABLE … ADD COLUMN IF NOT EXISTS …` + one bulk `INSERT … ON CONFLICT DO NOTHING` for default settings). Tables:
  - `sites` — houses (id, name, domain, base_url, tagline, description, logo_url, accent, accent_2, enabled, position, aspect_ratio, scrape_config jsonb, last_scraped_at)
  - `posts` — one row per post: `id` (sha1(site::slug)[:24]), site_id, slug, url, kind (`video` | `gallery` | `unknown`), title, name, description, post_description, thumbnail_url, `images` jsonb (all images in order), `media` jsonb (per-video: id = embed uuid, kind video/iframe, embedUrl, videoUrl, host, thumbnailUrl, durationSeconds), media_count, categories jsonb, category_slugs jsonb, tags jsonb, published_at, updated_at, scraped_at, views, likes, status (`published`/`hidden`), pinned_at, content_hash
  - `post_views` (post_id, viewer_key, day) PK — one view per visitor per post per day
  - `likes` (post_id, user_id) PK
  - `gallery_items` — admin gallery uploads (image_url, storage_path, position, status)
  - `sessions` — auth session cookie → identity snapshot
  - `settings` — key/value (see §2.7)
  - `scraper_keys` — Browserless key pool (api_key, priority, enabled, status ok/exhausted/invalid, `units_limit`, `units_used`, `units_period`, `units_checked_at`, last_used_at, last_error)
  - `ai_providers` — AI companion providers (kind openai/anthropic/gemini, base_url, api_key, model, priority, enabled, last_ok_at, last_error)
  - `scrape_runs` — run history (trigger manual/auto/cron, status, pages, added, updated, errors, notes jsonb)
- **Caching:** `cached(key, ttl, fn)` — in-process `Map` on `globalThis` for hot page queries: `sites-with-counts` 60 s, `home-data` 25 s, `listPosts` 30 s each query, `gallery` 30 s, `related:<id>` 60 s, `post:<id>` 20 s; `getSettings()` 20 s. Every admin mutation calls `invalidateCaches()` (clears settings cache + query cache) so edits show immediately. `listPosts` computes total with `COUNT(*) OVER()` in the same query (one round-trip); home sections run in parallel.
- **Boot:** `src/lib/boot.ts` `ensureBooted()` (called by every query entry point, memoised on globalThis) → `warmPool(5)` → `ensureSchema()` → `ensureSites()` (inserts default houses `desihub`, `desibabe` if missing) → `startScheduler()`. Not Next `instrumentation.ts` (that bundles for edge and breaks `pg`).

### 2.3 The scraper (`src/lib/scraper/*`)

- **All fetching happens inside a Browserless cloud Chrome session.** `job-code.ts` is a self-contained ES module string (no imports, backtick-free) POSTed to `POST {BROWSERLESS_BASE_URL}/function?token=<key>&timeout=<ms>` along with a context `{ site, items:[{url,type}], concurrency, budgetMs }`. It warms up on the origin, then fetches all pages **inside the page with `fetch()` + `DOMParser`** (no images/scripts) and extracts on the fly:
  - `post` — Next.js flight data (`self.__next_f`), JSON-LD (`VideoObject`, `BreadcrumbList`), meta og/twitter, iframes, category links; produces `{ name, title, description, post_description, thumbnail_url, images, embeds, categories, category_links, created_at, updated_at, related_urls, video_objects }`
  - `listing` — `/page/N` listing (JSON-LD ItemList or DOM fallback) → post URLs + next page
  - `category` — JSON-LD (`CollectionPage`/`ItemList` or `WebPage.mainEntity`)
  - `sitemap` — `<loc>` URLs
  - (`feed`, `feed_index`, `channel`, `tag` extractors exist from the desihub feed work but the current scheduler only uses sitemap + listing + post)
- **Orchestrator** (`run.ts`): `runScrape({trigger, siteIds?, pages?, batchSize?})` → for each enabled site: listing pages (`scrape_config.listingPattern` = `/page/{n}`, `pages` from settings) + sitemap diff (URLs already in `posts` are skipped, new ones capped at max(batchSize, 240)) → de-duped candidate post URLs → `runBrowserJob` in batches (~120 per session) → `applyPostRecords` → `ingest.ts` `upsertPostRecord` upserts by (site_id, slug) — adds / updates (changed content_hash) / unchanged. Global in-process lock `globalThis.__velvetScrapeLock` prevents overlapping runs. Every run recorded in `scrape_runs`.
- **Ingest model** (`ingest.ts`): `buildMedia(images, embeds)` — media i gets `thumbnailUrl = images[i]` for i < media.length (video posters), never images[0] for i>0; `post.photos` = all `images` for gallery posts, `images.slice(media.length)` for video posts (the "mixed" extra photos). `video_url = https://video.downloaddirect.xyz/<uuid>.mp4` from the embed URL `https://downloaddirect.xyz/embed/<uuid>`. Images not covered by a poster get `thumbnailUrl: null` (cover-capture module `covers.ts` + `capture-code.ts` exists — a Browserless screenshot of the player — but it is **not** wired into the scheduler; the seed left them null and the UI falls back gracefully).
- **Key pool & automatic failover** (`keys.ts`, `client.ts`): keys in `scraper_keys` ordered by `priority ASC, last_used_at ASC NULLS FIRST`; `acquireKey()` skips disabled / `exhausted` / `invalid` / over-limit keys (`units_used >= units_limit` for the current UTC month). On a job error: `401/403` → key marked `invalid`; `429` or out-of-units text → `exhausted`; concurrency/timeout/5xx → retried on the same key, then next healthy key. When no healthy key remains it throws `ScraperError('no_keys')` → run fails with a clear message.
- **Units tracking:** every successful `/function` call estimates cost from client round-trip time: `max(1, ceil(ms / 30000))` units, added to `scraper_keys.units_used` (rolling the counter when `units_period` != current `YYYY-MM`); the key auto-marks `exhausted` at the limit. **This is an estimate** — Browserless has no API to read the real balance; the dashboard is authoritative. Admin can edit `units_limit`, "Reset units", "Reset" key status.
- **Scheduling:** `startScheduler()` (called at boot) sets a 5-min `setInterval` that looks at the last `scrape_runs` row; if `auto_scrape_enabled != '0'` and the last run is older than `scrape_interval_hours` (default 24) → runs `runScrape({trigger:'auto'})`. Also `GET /api/cron/scrape?secret=CRON_SECRET` (external hook; GitHub Actions `.github/workflows/daily-scrape.yml` pings it daily at 03:37 UTC — needs repo variable `SITE_URL` and secret `CRON_SECRET`). A run orphaned >20 min is marked `interrupted` on the next tick.
- **Sites registry** (`sites.ts`): `SITE_SEEDS` default rows (desihub accent `#FF3D7F/#FFA94D`, aspect 0.75; desibabe `#B26BFF/#FF7AD9`, aspect 0.61). New houses can also be added from Admin → Sites (`POST /api/admin/sites`); they get scraped by the same generic pipeline (sitemap + `/page/{n}`), so a custom adapter would be a change in `job-code.ts` / `run.ts`.

### 2.4 Accounts, likes, views (`src/lib/auth.ts`, `supabase.ts`, `queries.ts`)

- Identities live in **Supabase Auth** (admin API with secret key, `email_confirm: true` on creation since the project has no SMTP). First registered account becomes `admin`, the rest `member`. Role stored in Supabase `app_metadata.app_role`.
- Login creates a random 32-byte token in `sessions` (30-day TTL) set as httpOnly cookie `velvet_session`; identity snapshot is re-validated from Supabase every 10 min. Logout deletes the row.
- **Likes:** only signed-in users (`/api/likes` checks session); toggle + `posts.likes` counter; `likedPostIds` marks state on the watch page.
- **Views:** `WatchPlayer` accumulates actual playback time; only after **5 s of playback** it POSTs `/api/views` (keeps a `velvet_visitor` httpOnly cookie UUID); `recordView` inserts into `post_views` (PK post_id+viewer+day → one per visitor per post per day) and increments `posts.views`. iframes don't count.
- Admin console auth is separate: password → HMAC cookie `velvet_admin` (`src/lib/admin.ts`, `ADMIN_PASSWORD`).

### 2.5 AI companion chat + live 3D host (`src/lib/ai.ts`, `src/app/api/chat`, `src/components/live-host/*`)

- **Live 3D host** (`src/components/live-host/`, three@0.186.1 + @pixiv/three-vrm@3.6.1 + the open-annie Apache-2.0 runtime vendored in `engine/`): a VRM woman rendered in WebGL — hero stage on the homepage (`HeroFX.tsx` → `LiveHost.tsx`) and a floating 3D launcher + chat-panel stage on every page (`HostWidget.tsx`). Click body zones (head, cheek, chest, waist, hips, legs) for canned lines + expressions; press & hold to make her bow forward, or hold & drag (up = back arch, down = forward, sideways = lean); she blinks, breathes, glances at your cursor, does random antics every 13–27 s. When the chat replies, she plays the face + co-speech gestures and lip-syncs (browser voice when unmuted, synthetic syllable mouth when muted). Assets: `public/vrm/host/{victoria,vita}.vrm` (VRoid official samples, CC0; manifest `public/vrm/host/manifest.json`), `public/vrm/clips/annie-blender/` (63 CC0 clips), `src/components/live-host/sculpt.ts` glamour pass (hips/thighs/waist/bust/shoulders), `look.ts` MToon stage look, CSP `connect-src` includes `blob:` for GLTF texture blobs.
- Floating 3D launcher (live VRM in a glowing circle + pulse rings + waving hand + "ON") bottom-right; opens the chat panel whose stage is the 3D host with clickable hot zones → playful reaction bubbles (canned, local), greeting, suggestions, composer, "via <provider>" label. If no AI provider is configured the panel answers from a small local in-character fallback (`localReply`) so the host never feels dead.
- `POST /api/chat { messages:[{role,content}] }` → `chatWithFallback`: providers from `ai_providers` where `enabled`, ordered by `priority ASC`; each called by kind:
  - `openai` — `POST {base_url}/chat/completions` (Bearer) — works with OpenAI, OpenRouter, Groq, Together, local servers
  - `anthropic` — `POST {base_url}/v1/messages` (x-api-key, anthropic-version)
  - `gemini` — `POST {base_url}/models/{model}:generateContent?key=`
  Failures (HTTP error/timeout 25 s/empty) are recorded in `ai_providers.last_error` and the next provider is tried; success sets `last_ok_at`. No providers → clean 502 "No AI provider is configured yet." Settings: `chat_enabled`, `chat_name`, `chat_persona` (belle|kitty|girl_1..girl_5), `chat_greeting`, `chat_system_prompt`.
- Admin → **AI companion** tab: fallback-chain view, add provider (kind/label/base_url/api_key/model/priority), per-provider **Test**, enable/disable, delete. **Currently no provider is configured in the DB — add one to light the chat up.**

### 2.6 Admin console (`/admin`, `src/components/admin/AdminDashboard.tsx`)

Password gate → sidebar sections:
- **Overview** — stats (posts, videos/views/likes + 24 h), scraper health, houses status, recent runs, Refresh button (spinner + "Refreshed" toast).
- **Scraper** — run now (select houses / listing pages), live run history.
- **API keys** — add key (+ priority, units/month), per-key card: status badge, priority, masked key, last used, **units left of limit with progress bar** (used, period), edit limit, Reset units, Reset status, Enable/Disable, Delete; pool totals.
- **AI companion** — providers (see §2.5).
- **Sites** — enable/pause houses, add a house (id/name/domain/tagline/accents), open page link.
- **Gallery** — upload photo (≤8 MB JPEG/PNG/WebP/GIF/AVIF → `velvet-gallery`), title/caption, hide/publish, delete.
- **Posts** — search by title/slug, filter by house, pin/unpin (homepage "Pinned by the editors" shelf), hide/restore.
- **Users** — list Supabase accounts, promote/demote, delete (also removes sessions + likes).
- **Settings** — Maintenance mode toggle + message; **Theme background** (upload video/photo ≤100 MB → `velvet-covers/theme-bg/`, or JSON `{url}` / `{clear:true}`; shader aurora/noir/ember; darkness 0–90); AI companion copy; automation (auto-scrape on/off, interval hours, pages per house, posts per cloud session); Gallery copy; Live copy.

Every admin mutation calls `invalidateCaches()`.

### 2.7 Settings keys (`settings` table)

`auto_scrape_enabled` (1), `scrape_interval_hours` (24), `scrape_pages_per_site` (3), `scrape_batch_size` (120), `live_enabled` (1), `live_heading`, `live_message`, `site_notice`, `gallery_heading`, `gallery_subheading`, `maintenance_mode` (0), `maintenance_message`, `theme_bg_type` ('' | video | image), `theme_bg_url`, `theme_bg_poster`, `theme_bg_shader` (aurora), `theme_bg_dim` (55), `landing_mode` (`live3d` | `showcase`), `chat_enabled` (1), `chat_name` (Belle), `chat_persona` (belle), `chat_greeting`, `chat_system_prompt`.

`PUT /api/admin/settings` only accepts the whitelist in `src/app/api/admin/settings/route.ts`.

### 2.8 Frontend / design system

- Theme tokens in `src/app/globals.css` (`--bg`, `--surface*`, `--line*`, `--fg*`, `--primary`, `--brass`, `--accent`…, HSL triplets; Tailwind maps them in `tailwind.config.ts`). Two themes: `ink` (default) and `ember` (ThemeSwitcher writes `data-theme` + localStorage `velvet.theme`; `ThemeScript` avoids flash).
- Fonts via `next/font/google`: Instrument Sans (body), Bricolage Grotesque (display), JetBrains Mono (mono).
- **Brand:** `BrandLogo.tsx` = Belle portrait (`public/brand/belle-face.webp`) + "Velvet" wordmark with sheen; `src/app/icon.png` + `apple-icon.png` (favicon from Belle's face). Character art in `public/assets/girls/` (belle, kitty, girl_1..girl_5, girl, girl1, gir1X2, girl3X2, night portrait).
- **HeroFX.tsx** — `--px/--py` pointer/scroll parallax vars on the stage; `.parallax-layer` with `--depth`; aurora blobs, grid, grain; rotating tagline; featured card; house chips; the **LiveHost** 3D stage fills the right column (transparent WebGL canvas over the hero aura) with a "Talk to Belle" CTA that opens the chat panel. `Reveal.tsx` scroll-reveal via IntersectionObserver. Animations/keyframes in `globals.css` (`brandSheen`, `floatY`, `chatRing`, `chatWave`, `chatPop`, `heroDrift`, `blobMorph`, `noiseShift`, `shimmerX`…). Reduced-motion respected.
- **BackgroundStage.tsx** — fixed `z-index:-1` video/image backdrop from `theme_bg_*` settings + shader + dim overlay (content scrolls over it, the video keeps playing). Rendered in `layout.tsx`.
- **Maintenance** — `layout.tsx` reads settings; if `maintenance_mode=1` and the visitor has no valid admin cookie → `<Maintenance>`; admins see the site + `MaintenanceBanner`.
- **Loading** — `src/app/loading.tsx` skeleton grid.

---

## 3. Local development

```bash
cd XXX
npm install
# .env.local must exist (it does on the dev box; contains every var)
npm run dev            # http://localhost:3000
npm run typecheck      # tsc --noEmit
npm run build          # next build (also validates)
node scripts/deploy.mjs --wait-only   # just health-poll the live site
```

The DB schema/settings/sites seed themselves on first request (`ensureBooted()`). `scripts/seed-import.mjs` re-imports the raw scraped datasets (`../data/export/posts.json`, `../data_desibabe/export/posts.json`) into `posts` idempotently (preserves views/likes/pins).

---

## 4. Deployment — BotKeep (how code gets live)

BotKeep workload `velvet` (id in `.env.local`: `BOTKEEP_WORKLOAD_ID`) runs **`npm start` → `node scripts/botkeep-boot.mjs`**:

1. installs deps if `node_modules` is missing **or any package in `package.json` is absent / at a different version** (`npm ci --include=dev`) — needed because the GitHub sync only overwrites source files, so new packages (e.g. `three`, `@pixiv/three-vrm`) would otherwise never be installed
2. **builds only if `.next/BUILD_ID` is missing OR `NEXT_PUBLIC_SITE_URL`/`NEXT_PUBLIC_SITE_NAME` changed** (fingerprint in `.next/.public-env`)
3. serves `next start -H 0.0.0.0 -p $SERVER_PORT`

The BotKeep **GitHub sync** pulls `MilenaMishina/velvet@main` into the workload directory. There are three sync modes (`POST /api/v1/developer/workloads/{id}/github/sync` with `{repository, branch, access:'public', mode, revision, confirmation:'velvet', requestId, restart}` — `revision` comes from `GET .../github`):

| Mode | What it does | When to use |
|---|---|---|
| **`merge`** (default, use this for normal code changes) | Overwrites/adds changed files from the repo; **never deletes** files that no longer exist in the repo. Faster (~1 min, ~30–60 files). | Normal deploys where files only changed/were added. **Gotcha:** it leaves the old `.next/` build in place and `botkeep-boot.mjs` then reuses it → you MUST delete `.next` and restart (the deploy script does this). Also leftover files removed from git stay on disk — harmless unless a rename/delete matters. |
| **`replace`** | Mirrors the whole repo tree: applies the full tree and removes files that are not in the repo. Slower (~2–3 min). | When files were **deleted or renamed** in the repo (dead routes/components would otherwise keep being built), first deploy after a big restructure, or when the server tree has drifted. |
| `folder` | Syncs a subdirectory only. | Not used. |

**Deploy procedure (automated in `scripts/deploy.mjs`):**

```bash
cd XXX
node scripts/deploy.mjs             # push main → merge sync → delete /.next → restart → wait /health 200
node scripts/deploy.mjs --replace   # same with replace-mode sync (use after deletions/renames)
```

What the script does under the hood (all via the BotKeep Developer API with `Authorization: Bearer $BOTKEEP_API_KEY` and an `Idempotency-Key` on writes):
1. `git push origin main` (with `GITHUB_TOKEN`)
2. `POST .../github/sync` `{mode}` → poll `GET .../github` until `progress.phase` is `complete`/idle and `source.commit` updated
3. `POST .../files/batch` `{action:'delete', paths:['/.next']}` (needed so the boot script rebuilds from the new source — see gotcha above)
4. `POST .../actions` `{action:'restart'}` → poll `GET https://velvet.bot-keep.xyz/health` until 200 (~1.5–2 min: install/build/start)

**Hard rules / warnings:**
- **Never delete or recreate the BotKeep workload/server** — the server is kept; only edit its files/env via the API.
- Don't run two deploys at once; the API rate-limits (429/409) — the script backs off and retries.
- Deploy env vars are set on the workload (see `CREDENTIALS.local.md` §1 for the list). Changing them: `PUT /api/v1/developer/workloads/{id}/environment` with `{key, value, isSecret}` (or use the BotKeep dashboard). They are only re-read at restart.
- The BotKeep API can occasionally report a stale "GitHub import is pending" (409). That happened once from an old failed October import; fixed with `POST .../github/recover {action:'rollback', confirmation:'velvet'}`. If env writes 409 with "A GitHub import is pending", call recover (rollback) first.
- Useful endpoints: `GET .../workloads/{id}` (status), `GET .../github` (sync state, revision), `GET .../logs?lines=200`, `GET .../files?directory=/`, `GET .../file?path=...`, `GET .../environment`, `GET .../startup-check`. OpenAPI: https://api.botkeep.cloud/api/v1/developer/openapi.json
- Live TTFB is ~1.2–1.5 s even for static files — BotKeep's network floor; the app adds only ~0.2–0.3 s warm thanks to caching. First request after a restart/rebuild is slow (~5 s) because of pool warm-up + first queries.

---

## 5. Repository & folder layout

```
F:\New Developemnts\VELVET\
├─ XXX\                      ← the deployed Next.js app (git repo root, branch main)
│  ├─ src\app\               pages + API routes (§2.1)
│  ├─ src\components\        UI: HeroFX, PostCard, PostFeed, PhotoGallery, WatchPlayer, LikeButton,
│  │                         SiteCard, Reveal, BackgroundStage, Maintenance, layout/*, chat/CompanionChat, admin/*
│  ├─ src\lib\               db.ts, queries.ts, auth.ts, admin.ts, supabase.ts, ai.ts, env.ts, boot.ts, format.ts, routes.ts, utils.ts
│  ├─ src\lib\scraper\       job-code.ts, capture-code.ts, client.ts, keys.ts, run.ts, ingest.ts, sites.ts, covers.ts
│  ├─ public\brand\          belle-face.webp (logo mark)
│  ├─ public\assets\girls\   character art (belle, kitty, girl_1..5, …)
│  ├─ scripts\               botkeep-boot.mjs (start), deploy.mjs (BotKeep deploy), seed-import.mjs
│  ├─ .github\workflows\daily-scrape.yml   (optional external cron ping)
│  ├─ .env.local             ALL secrets/env (git-ignored)
│  ├─ CREDENTIALS.local.md   human-readable credentials (git-ignored)
│  └─ .tmp\                  scratch from earlier work (git-ignored; contains an old GitHub token in rotate-gh.mjs — not needed by the app)
├─ Animated\                 original character art assets
├─ data\export\, data_desibabe\export\   raw scraped seed datasets (posts.json/csv, feeds, media, categories…)
└─ src\, package.json, README.md   the standalone Node scraper CLI (Browserless /function batches → SQLite → JSON/CSV export)
```

Git history highlights: `da8a8da` old v1 (SQLite) → `1b6d4bc` Velvet v2 rebuild (Postgres, houses, admin, key pool) → `eeb866d` gallery/mixed photo fix → `8891c37` AAA pass (brand, hero, AI companion, theme bg, maintenance, speed) → `6243e93` cache TTL tuning.

---

## 6. Known state / gotchas for the next agent

- **AI chat has no provider configured** — add one in `/admin → AI companion` (OpenAI-compatible / Anthropic / Gemini). Until then `/api/chat` returns 502 and the companion panel falls back to short local in-character replies from `localReply` (the API error bubble only shows for other failures).
- **Landing page modes (admin → Settings → Landing page):** `landing_mode` = `live3d` (default — VRM host + floating chat) or `showcase` (the hero's right column becomes `ShowcaseDeck`: a kinetic photo deck in `src/components/showcase/` — cards crash in, hold, then shred into 8 angled strips that fly off while the next card lands; images listed in `public/showcase/manifest.json`, 12 picked from `Animated/1`; the floating chat is hidden and no WebGL is loaded in this mode). Also keyed by ←/→ or the deck arrows, pauses off-screen, respects reduced-motion.
- **Theme background upload fixed:** the Supabase `velvet-covers` bucket had a 2 MB `file_size_limit` (raised to 100 MB via SQL — if the project is recreated run `UPDATE storage.buckets SET file_size_limit = 104857600 WHERE id = 'velvet-covers'`). `BackgroundStage.tsx` is now a client component that replaces the whole backdrop (opaque layer, edge-to-edge, behind all content) and **seamlessly loops video** using two phase-offset `<video>` copies cross-faded near the end of the clip (no restart flash; resumes when the tab becomes visible again). Shaders: aurora / noir / ember / none.
- **Character art around the site:** `src/components/layout/HostPeek.tsx` stages ONE host per page. `AuthScene` is a full-height split layout on `/login` (Kitty), `/signup` (girl1) and admin login (girl_5): form on the left, the single figure on the right over a colour spotlight with a silhouette rim glow, glint sweep, floor glow, drifting embers, a speech chip and soft pointer parallax. `HostFooterBand` closes each page with a single figure (Belle) beside a "Join Velvet" CTA. All motion is CSS and respects reduced-motion.
- **Live 3D host:** three-vrm/three are bundled by Next (no CDN); the 15 MB VRM streams from `public/vrm/host/`. `next.config.mjs` sets `experimental.cpus = 1` (all pages are force-dynamic; 4 static-generation workers OOM the 2 GB BotKeep workload) and CSP `connect-src 'self' blob: https:`. The stage pauses its render loop when scrolled out of view / tab hidden and lowers its pixel ratio if FPS drops. Framing is height-based (`frameFor(avatarHeight)`); swap hosts via `public/vrm/host/manifest.json` or the `modelUrl` prop. `window.__velvetHost` exposes the hero stage for debugging.
- **Browserless units are estimated locally** (`scraper_keys.units_used`); no API exists to query the real balance. Only one Browserless key is in the pool right now; add more in `/admin → API keys` for failover.
- **Scheduler** runs every `scrape_interval_hours` (24 h) from the app process; it does sitemap + `/page/N` listing → only new posts are fetched (already-indexed posts are skipped by URL). Manual runs from `/admin → Scraper` use the same path.
- **Mixed/gallery posts:** `posts.images` holds every image; `media[].thumbnailUrl` holds the per-video poster (image i for video i). Gallery posts have `media: []`. Watch page shows `post.photos` (= all images for gallery, extras for video posts). Don't rebuild photos from `media[].thumbnailUrl` only — that was the old bug.
- **Cover capture** (`covers.ts`, `capture-code.ts`) is not wired in; extra videos without a distinct image keep `thumbnailUrl: null` and cards fall back to text/title.
- **Old v1 files** (`data/tube.db`, `screenshots/`, `php-site/`, `juicyads.txt`, `src/` at the parent level) are leftovers — not used by the deployed app. The parent-level `src/` is the standalone scraper CLI used to generate the seed exports.
- The BotKeep API has aggressive rate limits; space calls out, handle 429/409 with backoff (the deploy script already does).
- The GitHub PAT in `.env.local` / `.tmp/rotate-gh.mjs` is a real token for the repo — rotate it on GitHub if this handoff leaves the machine.
