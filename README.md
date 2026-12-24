# Velvet v2

A nocturnal index of adult video houses. Velvet crawls partner sites through Browserless cloud browsers, keeps the catalogue in Postgres (Supabase), and presents each house on its own page — nothing is downloaded or re-hosted.

## What's in it

- **Home** — statement band, **house cards** (one per site, real logo + brand accent; click → that house's page), Trending today rail, editor pins, Gallery teaser, Live teaser, endless Fresh uploads.
- **House pages** (`/s/<siteId>`) — only that site's posts: banner with logo + stats, "Hot on <house>" rail, sort chips (newest / trending / most viewed / most liked / oldest) and the endless grid.
- **Trending today** (`/trending`) — ranked on real engagement from the last 24h (views + likes weighted, lifetime velocity as a tie-break).
- **Watch** (`/watch/<postId>`) — native `<video>` for direct mp4s, framed player for other embeds, per-video switcher for multi-video posts, photo-gallery layout for image posts, related posts. **A view only counts after 5 seconds of playback** (one per visitor per post per day). **Likes are only accepted from signed-in members.**
- **Gallery** (`/gallery`) — admin-only photo uploads (Supabase Storage bucket) shown publicly with a homepage teaser.
- **Live** (`/live`) — "in progress" teaser page, copy and toggle editable from admin.
- **Accounts** — Supabase Auth (email + password), first account becomes admin; session cookies map to local `sessions` rows.
- **Admin console** (`/admin`, password-gated) with sidebar sections:
  - **Overview** — counts, 24h engagement, scraper health, house status, recent runs.
  - **Scraper** — run now (all or selected houses, N listing pages), live run history.
  - **API keys** — Browserless key pool: add keys, priorities, enable/disable, reset, delete. **When one key runs out of units (401/429) it is marked and the next healthy key takes over automatically — no human needed.**
  - **Sites** — enable/pause houses, add a new house (gets its own `/s/<id>` page + scrape config).
  - **Gallery** — upload, title/caption, hide/publish, delete.
  - **Posts** — search, pin/unpin (homepage shelf), hide/restore.
  - **Users** — promote/demote, delete.
  - **Settings** — auto-scrape toggle, interval hours, listing pages, batch size, gallery/live copy.
- **Autonomous scraping** — in-process scheduler (every `scrape_interval_hours`, default 24h) + `GET /api/cron/scrape?secret=…` + a GitHub Actions daily ping. Each run refreshes the newest `/page/N` listing pages and diffs the sitemap for fresh posts, then fetches new posts through the Browserless key pool.
- **Unique covers** — every post's cover is its own poster; extra videos in a multi-video post use the post's extra images when present, never another video's thumbnail.
- **Two themes** — Ink (default) and Ember, via `data-theme` + CSS variables.

Stack: Next.js 14 (App Router) · TypeScript · Tailwind CSS · Postgres (`pg`) · Supabase Auth + Storage · Browserless `/function` cloud scraper.

## Routes

| Path | Purpose |
|---|---|
| `/` | Home — houses, trending, pins, gallery/live teasers, fresh uploads |
| `/s/[siteId]` | House page (desihub, desibabe, …) |
| `/watch/[id]` | Player + likes + 5s view counter |
| `/trending` | Trending today board |
| `/gallery` · `/live` | Gallery · Live teaser |
| `/search` · `/category/[slug]` · `/likes` | Search, tag pages, liked posts |
| `/login` · `/signup` | Account pages |
| `/admin` | Operator console (ADMIN_PASSWORD) |
| `/api/posts` · `/api/views` · `/api/likes` | Feed, view beacon, like toggle |
| `/api/auth/*` | login / signup / logout / me |
| `/api/admin/*` | login, logout, scraper/run, scraper/keys[/id], sites, gallery, posts, users, settings |
| `/api/cron/scrape?secret=` | External scrape trigger |
| `/health` | Liveness + DB check |

## Local development

```bash
npm install
cp .env.example .env.local   # fill in the values
npm run dev                  # http://localhost:3000
node scripts/seed-import.mjs # optional: import the scraped desihub/desibabe datasets
```

Schema is created/migrated automatically on first DB access (`ensureSchema`). Default houses (desihub, desibabe) and the default settings seed themselves.

## Deployment (BotKeep)

- Workload `velvet` runs `npm start` → `scripts/botkeep-boot.mjs` (installs if needed, builds when `.next` is missing or `NEXT_PUBLIC_*` changed, serves on `0.0.0.0:$SERVER_PORT`).
- Environment needed on the workload: `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `ADMIN_PASSWORD`, `CRON_SECRET`, `BROWSERLESS_SEED_KEY`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SITE_NAME`, `SUPABASE_GALLERY_BUCKET`, `SUPABASE_COVERS_BUCKET`.
- Push to `main` → sync from GitHub in BotKeep (replace mode) → build + restart.
- URL stays `https://velvet.bot-keep.xyz`.
