'use client';

import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Activity, Bot, Check, Clock, Database, Eye, EyeOff, ExternalLink, Film, Heart, Image as ImageIcon, KeyRound,
  LayoutDashboard, Loader2, Lock, LockOpen, LogOut, MessagesSquare, Palette, Pencil, Pin, PinOff, Play, Plus, RefreshCw, Save, Search, Settings as SettingsIcon,
  ShieldCheck, Sparkles, Trash2, TriangleAlert, Trophy, Upload, UserCheck, UserCog, UserX, Wrench, X, Zap,
} from 'lucide-react';

import { KissIcon } from '@/components/KissIcon';
import { formatCompactNumber, formatDateTime, formatRelativeTime } from '@/lib/format';
import { cn } from '@/lib/utils';

/* ---------------------------------- types ---------------------------------- */

interface SiteRow {
  id: string; name: string; domain: string; baseUrl: string; tagline: string | null; description: string | null; logoUrl: string | null;
  accent: string; accent2: string; enabled: boolean; position: number; aspectRatio: number; postCount: number; videoCount: number; todayCount: number; lastScrapedAt: string | null;
}
interface KeyRow { id: number; label: string; maskedKey: string; provider: string; enabled: boolean; status: string; priority: number; lastUsedAt: string | null; lastError: string | null; createdAt: string; unitsLimit: number; unitsUsed: number; unitsRemaining: number; unitsPeriod: string; unitsCheckedAt: string | null }
interface Pool { total: number; ok: number; exhausted: number; invalid: number; disabled: number; unitsRemaining?: number }
interface ProviderRow { id: number; label: string; kind: string; base_url: string; api_key: string; model: string; priority: number; enabled: boolean; last_ok_at: string | null; last_error: string | null; hasKey?: boolean }
interface ProviderKind { kind: string; label: string; defaultBase: string; models: string[] }
interface RunRow { id: number; siteId: string | null; trigger: string; startedAt: string; finishedAt: string | null; status: string; pages: number; added: number; updated: number; errors: number; notes: unknown }
interface UserRow { id: string; email: string; displayName: string; role: 'member' | 'admin'; suspended: boolean; createdAt: string; sessions: number; lastLoginAt: string | null; kisses: number }
interface ThreadRow { id: string; userId: string; authorName: string; title: string; body: string; imageUrl: string | null; status: string; pinnedAt: string | null; replyCount: number; createdAt: string; updatedAt: string }
interface PostRow { id: string; siteId: string; siteName: string; title: string; slug: string; kind: string; thumbnailUrl: string | null; views: number; likes: number; mediaCount: number; status: string; locked: boolean; price: number; publishedAt: string | null; scrapedAt: string; pinnedAt: string | null }
interface AdminData {
  stats: { posts: number; videos: number; sites: number; users: number; views: number; likes: number; gallery: number; threads: number; today: number; scraped24h: number };
  sites: SiteRow[]; users: UserRow[]; userError: string | null; runs: RunRow[]; keys: KeyRow[]; pool: Pool;
  settings: Record<string, string>; threads: ThreadRow[]; posts: PostRow[]; engagement: { views24: number; likes24: number };
  providers: ProviderRow[]; providerKinds: ProviderKind[];
}

type Tab = 'overview' | 'scraper' | 'keys' | 'ai' | 'sites' | 'threads' | 'posts' | 'users' | 'settings';

const TABS: Array<{ id: Tab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'scraper', label: 'Scraper', icon: Zap },
  { id: 'keys', label: 'API keys', icon: KeyRound },
  { id: 'ai', label: 'AI companion', icon: Bot },
  { id: 'sites', label: 'Sites', icon: Database },
  { id: 'threads', label: 'Threads', icon: MessagesSquare },
  { id: 'posts', label: 'Posts', icon: Film },
  { id: 'users', label: 'Users', icon: UserCog },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
];

const inputCls = 'rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm outline-none focus:border-primary/70';

async function api<T = unknown>(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data?: T; error?: string }> {
  try {
    const res = await fetch(url, { cache: 'no-store', ...init, headers: init?.body && !(init.body instanceof FormData) ? { 'Content-Type': 'application/json', ...(init?.headers || {}) } : init?.headers });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, status: res.status, error: (j as { error?: string }).error || `Request failed (${res.status})` };
    return { ok: true, status: res.status, data: (j as { data?: T }).data };
  } catch (e) {
    return { ok: false, status: 0, error: e instanceof Error ? e.message : 'Network error' };
  }
}

/* -------------------------------- dashboard -------------------------------- */

export function AdminDashboard({ initial }: { initial: AdminData }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('overview');
  const [data, setData] = useState<AdminData>(initial);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState<number | null>(null);
  const showToast = useCallback((kind: 'ok' | 'err', text: string) => { setToast({ kind, text }); setTimeout(() => setToast(null), 4200); }, []);

  const refreshAll = useCallback(async (silent = false) => {
    if (refreshing) return;
    setRefreshing(true);
    if (!silent) showToast('ok', 'Refreshing live data…');
    try {
      const [keys, runs, sites, threads, posts, users, settings, ai] = await Promise.all([
        api<{ keys: KeyRow[]; summary: Pool }>('/api/admin/scraper/keys'),
        api<{ runs: Array<Record<string, unknown>>; running: boolean }>('/api/admin/scraper/run'),
        api<{ sites: Array<Record<string, unknown>> }>('/api/admin/sites'),
        api<{ threads: ThreadRow[] }>('/api/admin/threads'),
        api<{ posts: Array<Record<string, unknown>> }>('/api/admin/posts?limit=80'),
        api<{ users: UserRow[] }>('/api/admin/users'),
        api<{ settings: Record<string, string> }>('/api/admin/settings'),
        api<{ providers: ProviderRow[]; kinds: ProviderKind[] }>('/api/admin/ai'),
      ]);
      const failed = [keys, runs, sites, threads, posts, users, settings, ai].filter((r) => !r.ok).length;
      setData((d) => ({
        ...d,
        keys: keys.ok && keys.data ? keys.data.keys : d.keys,
        pool: keys.ok && keys.data ? keys.data.summary : d.pool,
        runs: runs.ok && runs.data ? runs.data.runs.map((r) => ({
          id: Number(r.id), siteId: r.site_id ? String(r.site_id) : null, trigger: String(r.trigger), startedAt: String(r.started_at), finishedAt: r.finished_at ? String(r.finished_at) : null,
          status: String(r.status), pages: Number(r.pages ?? 0), added: Number(r.added ?? 0), updated: Number(r.updated ?? 0), errors: Number(r.errors ?? 0), notes: r.notes ?? null,
        })) : d.runs,
        users: users.ok && users.data ? users.data.users : d.users,
        settings: settings.ok && settings.data ? settings.data.settings : d.settings,
        providers: ai.ok && ai.data ? ai.data.providers : d.providers,
        providerKinds: ai.ok && ai.data ? ai.data.kinds : d.providerKinds,
        sites: sites.ok && sites.data ? sites.data.sites.map((s) => ({
          id: String(s.id), name: String(s.name), domain: String(s.domain), baseUrl: String(s.base_url), tagline: s.tagline ? String(s.tagline) : null,
          description: s.description ? String(s.description) : null, logoUrl: s.logo_url ? String(s.logo_url) : null, accent: String(s.accent), accent2: String(s.accent_2),
          enabled: Boolean(s.enabled), position: Number(s.position ?? 0), aspectRatio: Number(s.aspect_ratio ?? 0.75), postCount: Number(s.post_count ?? 0),
          videoCount: Number(s.video_count ?? 0), todayCount: Number(s.today_count ?? 0), lastScrapedAt: s.last_scraped_at ? String(s.last_scraped_at) : null,
        })) : d.sites,
        threads: threads.ok && threads.data ? threads.data.threads : d.threads,
        posts: posts.ok && posts.data ? posts.data.posts.map((p) => ({
          id: String(p.id), siteId: String(p.site_id),
          siteName: d.sites.find((s) => s.id === String(p.site_id))?.name || String(p.site_id),
          title: String(p.title), slug: String(p.slug), kind: String(p.kind),
          thumbnailUrl: p.thumbnail_url ? String(p.thumbnail_url) : null,
          views: Number(p.views ?? 0), likes: Number(p.likes ?? 0), mediaCount: Number(p.media_count ?? 0),
          status: String(p.status), locked: Boolean(p.locked), price: Number(p.price ?? 0),
          publishedAt: p.published_at ? String(p.published_at) : null,
          scrapedAt: p.scraped_at ? String(p.scraped_at) : new Date().toISOString(),
          pinnedAt: p.pinned_at ? String(p.pinned_at) : null,
        })) : d.posts,
      }));
      router.refresh();
      setLastRefreshed(Date.now());
      if (!silent) showToast(failed ? 'err' : 'ok', failed ? `Refreshed · ${failed} section${failed === 1 ? '' : 's'} had a warning` : 'All data refreshed just now');
    } finally {
      setRefreshing(false);
    }
  }, [router, showToast]);

  const logout = async () => { await fetch('/api/admin/logout', { method: 'POST' }).catch(() => {}); router.refresh(); };

  return (
    <>
      <header className="nav-surface fixed inset-x-0 top-0 z-50 h-16 border-b border-line">
        <div className="signal-gradient absolute inset-x-0 bottom-[-1px] h-px opacity-70" aria-hidden />
        <div className="mx-auto flex h-full max-w-[1720px] items-center gap-3 px-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex min-w-0 items-center gap-2.5" title="Back to the visitor site">
            <span className="signal-gradient grid size-9 shrink-0 place-items-center rounded-control shadow-glow"><ShieldCheck className="size-[1.05rem] text-primary-foreground" aria-hidden /></span>
            <span className="min-w-0">
              <span className="block truncate font-display text-base font-extrabold leading-none">Velvet Admin</span>
              <span className="mt-0.5 block text-[0.58rem] font-bold uppercase tracking-[0.14em] text-foreground-subtle">Operator console</span>
            </span>
            <span className="ml-1 hidden shrink-0 rounded-pill border border-brass/40 bg-brass/10 px-2 py-0.5 text-[0.56rem] font-extrabold uppercase tracking-[0.12em] text-brass sm:inline">Separate panel</span>
          </Link>
          <span className="mx-auto hidden items-center gap-2 rounded-pill border border-line bg-surface/60 px-3.5 py-1.5 text-xs font-semibold text-foreground-subtle md:inline-flex" aria-live="polite">
            {refreshing ? (
              <><Loader2 className="size-3.5 animate-spin text-primary" aria-hidden /> <span className="text-foreground">Refreshing live data…</span></>
            ) : lastRefreshed ? (
              <><Check className="size-3.5 text-success" aria-hidden /> <span>Synced <span className="text-foreground-muted">{formatRelativeTime(new Date(lastRefreshed).toISOString())}</span></span></>
            ) : (
              <>Admin view · the visitor navbar is hidden here</>
            )}
          </span>
          <div className="ml-auto flex items-center gap-1.5">
            <button type="button" onClick={() => void refreshAll()} disabled={refreshing} className="inline-flex items-center gap-1.5 rounded-pill border border-line bg-surface/70 px-3.5 py-2 text-xs font-bold text-foreground-muted transition-colors hover:border-primary/60 hover:text-foreground disabled:opacity-60">
              <RefreshCw className={cn('size-3.5', refreshing && 'animate-spin')} aria-hidden />
              <span className="hidden sm:inline">{refreshing ? 'Refreshing…' : 'Refresh data'}</span>
            </button>
            <Link href="/" className="hidden items-center gap-1.5 rounded-pill border border-line bg-surface/70 px-3.5 py-2 text-xs font-bold text-foreground-muted transition-colors hover:border-primary/60 hover:text-foreground sm:inline-flex">
              <ExternalLink className="size-3.5" aria-hidden /> View site
            </Link>
            <button type="button" onClick={() => void logout()} title="Sign out of the operator console" className="inline-flex items-center gap-1.5 rounded-pill border border-line bg-surface/70 px-3.5 py-2 text-xs font-bold text-foreground-muted transition-colors hover:border-danger/60 hover:text-danger">
              <LogOut className="size-3.5" aria-hidden /> <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
        {refreshing ? <span className="admin-progress absolute inset-x-0 bottom-0 h-0.5 overflow-hidden" aria-hidden><span className="block h-full w-1/3 bg-primary" /></span> : null}
      </header>
      <div className="admin-shell mx-auto max-w-[1720px] px-4 pb-8 pt-6 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-6 lg:flex-row">
        {/* Sidebar */}
        <aside className="lg:w-60 lg:shrink-0">
          <div className="panel rounded-card p-3 lg:sticky lg:top-24">
            <p className="px-2 pb-2 pt-1 text-[0.6rem] font-extrabold uppercase tracking-[0.16em] text-foreground-subtle">Manage</p>
            <nav className="no-scrollbar -mx-1 flex gap-1 overflow-x-auto px-1 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0" aria-label="Admin sections">
              {TABS.map((t) => {
                const Icon = t.icon;
                const badge = t.id === 'posts' ? formatCompactNumber(data.stats.posts)
                  : t.id === 'users' ? String(data.users.length)
                    : t.id === 'sites' ? String(data.sites.length)
                      : t.id === 'keys' ? String(data.keys.length)
                        : t.id === 'threads' ? String(data.threads.length) : null;
                return (
                  <button key={t.id} type="button" aria-current={tab === t.id ? 'page' : undefined} onClick={() => { setTab(t.id); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className={cn('admin-tab flex shrink-0 items-center gap-2.5 rounded-control px-3 py-2 text-[0.8rem] font-semibold transition-all', tab === t.id ? 'admin-tab-active text-foreground' : 'text-foreground-muted hover:bg-surface-raised/60 hover:text-foreground')}>
                    <Icon className={cn('size-4', tab === t.id ? 'text-primary' : '')} aria-hidden />
                    <span>{t.label}</span>
                    {badge ? <span className="ml-auto hidden rounded-pill bg-surface-sunken px-1.5 py-0.5 text-[0.58rem] font-bold tabular-nums text-foreground-subtle lg:inline">{badge}</span> : null}
                  </button>
                );
              })}
            </nav>
          </div>
        </aside>

        {/* Content */}
        <div key={tab} className="admin-tab-in min-w-0 flex-1">
          {tab === 'overview' ? <OverviewTab data={data} onRefresh={refreshAll} refreshing={refreshing} /> : null}
          {tab === 'scraper' ? <ScraperTab data={data} onRefresh={refreshAll} toast={showToast} /> : null}
          {tab === 'keys' ? <KeysTab data={data} onRefresh={refreshAll} toast={showToast} /> : null}
          {tab === 'ai' ? <AiTab data={data} onRefresh={refreshAll} toast={showToast} /> : null}
          {tab === 'sites' ? <SitesTab data={data} onRefresh={refreshAll} toast={showToast} /> : null}
          {tab === 'threads' ? <ThreadsAdminTab data={data} onRefresh={refreshAll} toast={showToast} /> : null}
          {tab === 'posts' ? <PostsTab data={data} onRefresh={refreshAll} toast={showToast} /> : null}
          {tab === 'users' ? <UsersTab data={data} onRefresh={refreshAll} toast={showToast} /> : null}
          {tab === 'settings' ? <SettingsTab data={data} onRefresh={refreshAll} toast={showToast} /> : null}
        </div>
      </div>

      {toast ? (
        <div role="status" className={cn('animate-toast-in fixed bottom-6 left-1/2 z-[100] flex -translate-x-1/2 items-center gap-2 rounded-pill px-5 py-2.5 text-sm font-bold shadow-lifted', toast.kind === 'ok' ? 'bg-success text-black' : 'bg-danger text-white')}>
          {toast.kind === 'ok' ? <Check className="size-4 shrink-0" aria-hidden /> : <TriangleAlert className="size-4 shrink-0" aria-hidden />}
          {toast.text}
        </div>
      ) : null}
    </div>
    </>
  );
}

/* --------------------------------- shared ---------------------------------- */

function SectionHead({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div><h2 className="font-display text-2xl font-extrabold tracking-[-0.03em]">{title}</h2>{sub ? <p className="mt-1 text-sm text-foreground-muted">{sub}</p> : null}</div>
      {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
    </div>
  );
}

function Stat({ label, value, hint, icon: Icon }: { label: string; value: string; hint?: string; icon: React.ComponentType<{ className?: string }> }) {
  return (
    <div className="panel rounded-card p-4">
      <div className="flex items-center justify-between"><p className="text-[0.65rem] font-bold uppercase tracking-[0.1em] text-foreground-subtle">{label}</p><Icon className="size-4 text-primary" aria-hidden /></div>
      <p className="mt-2 font-display text-[1.7rem] font-extrabold leading-none tabular-nums">{value}</p>
      {hint ? <p className="mt-1.5 text-xs text-foreground-subtle">{hint}</p> : null}
    </div>
  );
}

/* --------------------------------- overview -------------------------------- */

function OverviewTab({ data, onRefresh, refreshing }: { data: AdminData; onRefresh: () => Promise<void>; refreshing?: boolean }) {
  const lastRun = data.runs[0];
  return (
    <div className="space-y-6">
      <SectionHead title="Overview" sub="Live health of the catalogue and the scraper.">
        <button type="button" onClick={() => void onRefresh()} disabled={refreshing} className="inline-flex items-center gap-1.5 rounded-pill border border-line px-4 py-2 text-xs font-bold text-foreground-muted transition-colors hover:border-primary/60 hover:text-foreground disabled:opacity-60">
          <RefreshCw className={cn('size-3.5', refreshing && 'animate-spin')} aria-hidden /> {refreshing ? 'Refreshing…' : 'Refresh'}
        </button>
      </SectionHead>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Posts" value={formatCompactNumber(data.stats.posts)} hint={`${formatCompactNumber(data.stats.today)} in the last 24h`} icon={Film} />
        <Stat label="Videos" value={formatCompactNumber(data.stats.videos)} hint={`${formatCompactNumber(data.stats.threads ?? data.threads.length)} community threads`} icon={Play} />
        <Stat label="Views" value={formatCompactNumber(data.stats.views)} hint={`${formatCompactNumber(data.engagement.views24)} in the last 24h`} icon={Eye} />
        <Stat label="Likes" value={formatCompactNumber(data.stats.likes)} hint={`${formatCompactNumber(data.engagement.likes24)} in the last 24h`} icon={Heart} />
        <Stat label="Members" value={formatCompactNumber(data.stats.users)} hint={`${data.users.filter((u) => u.suspended).length} suspended`} icon={UserCog} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="panel rounded-card p-5">
          <h3 className="inline-flex items-center gap-2 font-display text-lg font-extrabold"><Zap className="size-4 text-primary" aria-hidden /> Scraper health</h3>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-foreground-muted">API key pool</dt><dd className="font-semibold">{data.pool.ok} healthy of {data.pool.total}{data.pool.exhausted ? ` · ${data.pool.exhausted} out of units` : ''}</dd></div>
            <div className="flex justify-between"><dt className="text-foreground-muted">Auto-scrape</dt><dd className="font-semibold">{data.settings.auto_scrape_enabled === '0' ? 'Paused' : `Every ${data.settings.scrape_interval_hours || '24'}h`}</dd></div>
            <div className="flex justify-between"><dt className="text-foreground-muted">Last run</dt><dd className="font-semibold">{lastRun ? `${lastRun.status} · ${formatRelativeTime(lastRun.finishedAt || lastRun.startedAt)}` : 'Never'}</dd></div>
            <div className="flex justify-between"><dt className="text-foreground-muted">Last run added</dt><dd className="font-semibold tabular-nums">{lastRun ? `+${lastRun.added} added · ${lastRun.updated} updated · ${lastRun.errors} errors` : '—'}</dd></div>
          </dl>
        </div>
        <div className="panel rounded-card p-5">
          <h3 className="inline-flex items-center gap-2 font-display text-lg font-extrabold"><Database className="size-4 text-brass" aria-hidden /> Houses</h3>
          <ul className="mt-3 space-y-2.5">
            {data.sites.map((s) => (
              <li key={s.id} className="flex items-center gap-3">
                <span className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-lg bg-white ring-1 ring-line">{s.logoUrl ? <img src={s.logoUrl} alt="" className="size-full object-cover" /> : null}</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{s.name}</span><span className="block text-xs text-foreground-subtle">{s.domain} · {formatCompactNumber(s.postCount)} posts · {s.lastScrapedAt ? `synced ${formatRelativeTime(s.lastScrapedAt)}` : 'never synced'}</span></span>
                <span className={cn('rounded-pill px-2 py-0.5 text-[0.62rem] font-bold', s.enabled ? 'bg-success/15 text-success' : 'bg-surface-raised text-foreground-subtle')}>{s.enabled ? 'LIVE' : 'OFF'}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="panel rounded-card p-5">
        <h3 className="inline-flex items-center gap-2 font-display text-lg font-extrabold"><Clock className="size-4 text-foreground-muted" aria-hidden /> Recent runs</h3>
        <RunTable runs={data.runs.slice(0, 6)} sites={data.sites} />
      </div>
    </div>
  );
}

function RunTable({ runs, sites }: { runs: RunRow[]; sites: SiteRow[] }) {
  if (!runs.length) return <p className="mt-3 text-sm text-foreground-subtle">No runs recorded yet.</p>;
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full min-w-[560px] text-left text-sm">
        <thead><tr className="border-b border-line text-[0.65rem] font-bold uppercase tracking-[0.08em] text-foreground-subtle"><th className="py-2 pr-3">When</th><th className="py-2 pr-3">Trigger</th><th className="py-2 pr-3">Status</th><th className="py-2 pr-3 text-right">Added</th><th className="py-2 pr-3 text-right">Updated</th><th className="py-2 pr-3 text-right">Errors</th><th className="py-2 text-right">Duration</th></tr></thead>
        <tbody>
          {runs.map((r) => (
            <tr key={r.id} className="border-b border-line/60 last:border-0">
              <td className="py-2 pr-3 text-xs text-foreground-muted" title={formatDateTime(r.startedAt)}>{formatRelativeTime(r.startedAt)}</td>
              <td className="py-2 pr-3 text-xs capitalize">{r.trigger}</td>
              <td className="py-2 pr-3"><span className={cn('rounded-pill px-2 py-0.5 text-[0.62rem] font-bold', r.status === 'success' ? 'bg-success/15 text-success' : r.status === 'error' ? 'bg-danger/15 text-danger' : 'bg-warning/15 text-warning')}>{r.status}</span></td>
              <td className="py-2 pr-3 text-right tabular-nums">+{r.added}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{r.updated}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{r.errors}</td>
              <td className="py-2 text-right text-xs text-foreground-subtle">{r.finishedAt ? `${Math.max(1, Math.round((Date.parse(r.finishedAt) - Date.parse(r.startedAt)) / 1000))}s` : 'running'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* --------------------------------- scraper --------------------------------- */

function ScraperTab({ data, onRefresh, toast }: { data: AdminData; onRefresh: () => Promise<void>; toast: (k: 'ok' | 'err', t: string) => void }) {
  const [running, setRunning] = useState(false);
  const [siteIds, setSiteIds] = useState<string[]>([]);
  const [pages, setPages] = useState<string>(data.settings.scrape_pages_per_site || '3');
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const run = async () => {
    setRunning(true);
    const r = await api<Record<string, unknown>>('/api/admin/scraper/run', { method: 'POST', body: JSON.stringify({ siteIds: siteIds.length ? siteIds : undefined, pages: Number(pages) || undefined }) });
    setRunning(false);
    if (!r.ok) { toast('err', r.error || 'Scrape failed'); return; }
    setResult(r.data as Record<string, unknown>);
    toast('ok', `Scrape finished: +${(r.data as { totals?: { added?: number } })?.totals?.added ?? 0} new posts`);
    await onRefresh();
  };

  // Poll while a run is in flight (server-side in-process lock).
  useEffect(() => {
    if (!running) return;
    timer.current = setInterval(() => { void onRefresh(); }, 6000);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, [running, onRefresh]);

  const toggleSite = (id: string) => setSiteIds((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const totals = (result as { totals?: { fetched?: number; added?: number; updated?: number; errors?: number } } | null)?.totals;

  return (
    <div className="space-y-6">
      <SectionHead title="Scraper" sub="Pull the newest posts from every house through the Browserless key pool." />

      <div className="panel rounded-card p-5">
        <h3 className="font-display text-lg font-extrabold">Run now</h3>
        <p className="mt-1 text-sm text-foreground-muted">A run refreshes the newest listing pages and sitemap for each enabled house, then fetches any posts that are not indexed yet.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {data.sites.map((s) => (
            <button key={s.id} type="button" onClick={() => toggleSite(s.id)} className={cn('chip', siteIds.includes(s.id) && 'chip-active')}>{siteIds.includes(s.id) ? <Check className="size-3.5" aria-hidden /> : null}{s.name}</button>
          ))}
          {siteIds.length === 0 ? <span className="self-center text-xs text-foreground-subtle">No house selected → all enabled houses</span> : null}
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="block"><span className="text-xs font-bold text-foreground-muted">Listing pages per house</span>
            <input type="number" min={1} max={20} value={pages} onChange={(e) => setPages(e.target.value)} className="mt-1 block w-28 rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm outline-none focus:border-primary/70" />
          </label>
          <button type="button" onClick={() => void run()} disabled={running} className="signal-gradient inline-flex items-center gap-2 rounded-control px-5 py-2.5 text-sm font-extrabold text-primary-foreground shadow-glow disabled:opacity-60">
            {running ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Zap className="size-4" aria-hidden />} {running ? 'Scraping…' : 'Run scrape now'}
          </button>
        </div>
        {totals ? (
          <p className="mt-4 rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm text-foreground-muted">
            Last manual run: <span className="font-semibold text-foreground">{totals.fetched ?? 0} fetched</span>, <span className="font-semibold text-success">+{totals.added ?? 0} added</span>, <span className="font-semibold">{totals.updated ?? 0} updated</span>, <span className="font-semibold text-danger">{totals.errors ?? 0} errors</span>.
          </p>
        ) : null}
      </div>

      <div className="panel rounded-card p-5">
        <h3 className="font-display text-lg font-extrabold">Run history</h3>
        <RunTable runs={data.runs} sites={data.sites} />
      </div>
    </div>
  );
}

/* ---------------------------------- keys ----------------------------------- */

function UnitsBar({ used, limit }: { used: number; limit: number }) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const tone = pct >= 90 ? 'bg-danger' : pct >= 70 ? 'bg-warning' : 'bg-success';
  return (
    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-pill bg-surface-sunken" title={`${used} of ${limit} units used this month`}>
      <div className={cn('h-full rounded-pill transition-all duration-500', tone)} style={{ width: `${pct}%` }} />
    </div>
  );
}

function KeysTab({ data, onRefresh, toast }: { data: AdminData; onRefresh: () => Promise<void>; toast: (k: 'ok' | 'err', t: string) => void }) {
  const [label, setLabel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [priority, setPriority] = useState('100');
  const [unitsLimit, setUnitsLimit] = useState('1000');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [editLimit, setEditLimit] = useState('');
  const [rowBusy, setRowBusy] = useState<number | null>(null);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKey.trim()) return;
    setBusy(true);
    const r = await api('/api/admin/scraper/keys', { method: 'POST', body: JSON.stringify({ label, apiKey, priority: Number(priority) || 100, unitsLimit: Number(unitsLimit) || 1000 }) });
    setBusy(false);
    if (!r.ok) { toast('err', r.error || 'Could not add key'); return; }
    toast('ok', 'Key added to the pool');
    setApiKey(''); setLabel('');
    await onRefresh();
  };
  const patch = async (id: number, body: Record<string, unknown>, msg: string) => {
    setRowBusy(id);
    const r = await api(`/api/admin/scraper/keys/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
    setRowBusy(null);
    toast(r.ok ? 'ok' : 'err', r.ok ? msg : r.error || 'Failed');
    await onRefresh();
  };
  const remove = async (id: number) => {
    setRowBusy(id);
    const r = await api(`/api/admin/scraper/keys/${id}`, { method: 'DELETE' });
    setRowBusy(null);
    toast(r.ok ? 'ok' : 'err', r.ok ? 'Key removed' : r.error || 'Failed');
    await onRefresh();
  };
  const saveLimit = async (id: number) => {
    const n = Number(editLimit);
    if (!Number.isFinite(n) || n < 0) { toast('err', 'Enter a valid unit limit'); return; }
    await patch(id, { unitsLimit: Math.round(n) }, `Monthly unit limit set to ${Math.round(n)}`);
    setEditing(null);
  };

  const statusStyle = (s: string, enabled: boolean) => !enabled ? 'bg-surface-raised text-foreground-subtle' : s === 'ok' ? 'bg-success/15 text-success' : s === 'exhausted' ? 'bg-warning/15 text-warning' : 'bg-danger/15 text-danger';
  const totalRemaining = data.keys.reduce((a, k) => a + (k.status === 'invalid' || !k.enabled ? 0 : Math.max(0, k.unitsRemaining)), 0);
  const totalLimit = data.keys.reduce((a, k) => a + (Number(k.unitsLimit) || 0), 0);
  const totalUsed = data.keys.reduce((a, k) => a + (Number(k.unitsUsed) || 0), 0);

  return (
    <div className="space-y-6">
      <SectionHead title="API keys" sub="Browserless keys are used in priority order. Units are tracked per key per month — when a key reaches its limit or runs out, the scraper automatically moves to the next healthy key." />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Units left (all keys)" value={formatCompactNumber(totalRemaining)} hint={`of ${formatCompactNumber(totalLimit)} · ${formatCompactNumber(totalUsed)} used`} icon={Zap} />
        <Stat label="Healthy keys" value={String(data.pool.ok)} icon={Check} />
        <Stat label="Out of units" value={String(data.pool.exhausted)} icon={TriangleAlert} />
        <Stat label="Total keys" value={String(data.pool.total)} hint={`${data.pool.invalid} invalid · ${data.pool.disabled} disabled`} icon={KeyRound} />
      </div>

      <form onSubmit={add} className="panel rounded-card p-5">
        <h3 className="font-display text-lg font-extrabold">Add a key</h3>
        <p className="mt-1 text-sm text-foreground-muted">Paste another Browserless account key — it joins the pool and takes over automatically when earlier keys are exhausted. Free-plan keys get 1,000 units a month; raise the limit if the account is on a paid plan.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-[1.1fr_1.5fr_0.4fr_0.5fr_auto]">
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Label (e.g. account 2)" className="rounded-control border border-line bg-surface-sunken px-3 py-2.5 text-sm outline-none focus:border-primary/70" />
          <input value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="Browserless API key" className="rounded-control border border-line bg-surface-sunken px-3 py-2.5 font-mono text-sm outline-none focus:border-primary/70" autoComplete="off" spellCheck={false} />
          <input value={priority} onChange={(e) => setPriority(e.target.value)} type="number" title="Priority (lower = used first)" placeholder="Priority" className="rounded-control border border-line bg-surface-sunken px-3 py-2.5 text-sm outline-none focus:border-primary/70" />
          <input value={unitsLimit} onChange={(e) => setUnitsLimit(e.target.value)} type="number" min={0} title="Monthly unit limit" placeholder="Units/mo" className="rounded-control border border-line bg-surface-sunken px-3 py-2.5 text-sm outline-none focus:border-primary/70" />
          <button disabled={busy || !apiKey.trim()} className="signal-gradient inline-flex items-center justify-center gap-1.5 rounded-control px-5 py-2.5 text-sm font-extrabold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5 disabled:opacity-60">{busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Plus className="size-4" aria-hidden />} Add key</button>
        </div>
        <p className="mt-2 text-[0.68rem] text-foreground-subtle">Priority (lower number is tried first) · Units/month — 1 unit = 30 seconds of browser time, free plan = 1,000 units.</p>
      </form>

      <div className="space-y-3">
        {data.keys.length === 0 ? <p className="rounded-card border border-dashed border-line-strong p-8 text-center text-sm text-foreground-subtle">No keys yet — add the first Browserless key above.</p> : null}
        {data.keys.map((k) => {
          const pct = k.unitsLimit > 0 ? Math.min(100, Math.round((k.unitsUsed / k.unitsLimit) * 100)) : 100;
          return (
            <div key={k.id} className="panel rounded-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    {k.label}
                    <span className={cn('rounded-pill px-2 py-0.5 text-[0.62rem] font-bold uppercase', statusStyle(k.status, k.enabled))}>{!k.enabled ? 'disabled' : k.status}</span>
                    <span className="rounded-pill border border-line px-2 py-0.5 text-[0.62rem] font-bold text-foreground-subtle">priority {k.priority}</span>
                  </p>
                  <p className="mt-0.5 font-mono text-xs text-foreground-subtle">{k.maskedKey} · added {formatRelativeTime(k.createdAt)} · last used {k.lastUsedAt ? formatRelativeTime(k.lastUsedAt) : 'never'}</p>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  {k.status !== 'ok' ? <button type="button" disabled={rowBusy === k.id} onClick={() => void patch(k.id, { reset: true, enabled: true }, 'Key reset to healthy')} className="rounded-pill border border-line px-2.5 py-1 text-[0.66rem] font-bold text-foreground-muted hover:text-foreground disabled:opacity-50">Reset</button> : null}
                  <button type="button" disabled={rowBusy === k.id} onClick={() => void patch(k.id, { enabled: !k.enabled }, k.enabled ? 'Key disabled' : 'Key enabled')} className="rounded-pill border border-line px-2.5 py-1 text-[0.66rem] font-bold text-foreground-muted hover:text-foreground disabled:opacity-50">{k.enabled ? 'Disable' : 'Enable'}</button>
                  <button type="button" disabled={rowBusy === k.id} onClick={() => void patch(k.id, { resetUnits: true }, 'Units counter reset for this month')} className="rounded-pill border border-line px-2.5 py-1 text-[0.66rem] font-bold text-foreground-muted hover:text-foreground disabled:opacity-50">Reset units</button>
                  <button type="button" aria-label="Delete key" disabled={rowBusy === k.id} onClick={() => void remove(k.id)} className="grid size-7 place-items-center rounded-full text-foreground-subtle hover:bg-danger/15 hover:text-danger disabled:opacity-50">{rowBusy === k.id ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Trash2 className="size-3.5" aria-hidden />}</button>
                </div>
              </div>

              <div className="mt-3">
                <div className="flex flex-wrap items-end justify-between gap-2 text-xs">
                  <p className="font-semibold text-foreground">
                    <span className={cn(pct >= 90 ? 'text-danger' : pct >= 70 ? 'text-warning' : 'text-success')}>{formatCompactNumber(k.unitsRemaining)}</span>
                    <span className="text-foreground-muted"> units left of {formatCompactNumber(k.unitsLimit)}</span>
                    <span className="text-foreground-subtle"> · {formatCompactNumber(k.unitsUsed)} used · {k.unitsPeriod}</span>
                  </p>
                  {editing === k.id ? (
                    <span className="flex items-center gap-1.5">
                      <input value={editLimit} onChange={(e) => setEditLimit(e.target.value)} type="number" min={0} autoFocus className="w-24 rounded-control border border-line bg-surface-sunken px-2 py-1 text-xs outline-none focus:border-primary/70" />
                      <button type="button" onClick={() => void saveLimit(k.id)} className="rounded-pill bg-primary px-2.5 py-1 text-[0.66rem] font-bold text-primary-foreground">Save</button>
                      <button type="button" onClick={() => setEditing(null)} className="rounded-pill border border-line px-2.5 py-1 text-[0.66rem] font-bold text-foreground-muted">Cancel</button>
                    </span>
                  ) : (
                    <button type="button" onClick={() => { setEditing(k.id); setEditLimit(String(k.unitsLimit)); }} className="rounded-pill border border-line px-2.5 py-1 text-[0.66rem] font-bold text-foreground-muted hover:text-foreground">Edit limit</button>
                  )}
                </div>
                <UnitsBar used={k.unitsUsed} limit={k.unitsLimit} />
              </div>

              {k.lastError ? <p className="mt-2.5 rounded-control border border-warning/30 bg-warning/10 px-3 py-1.5 text-xs text-warning" title={k.lastError}>{k.lastError}</p> : null}
            </div>
          );
        })}
      </div>

      <p className="text-xs text-foreground-subtle">
        Units are an estimate from our own session times (1 unit per started 30 seconds, minimum 1 per session) — the Browserless dashboard shows the account&apos;s authoritative balance. Counters roll over automatically at the start of each UTC month.
      </p>
    </div>
  );
}

/* ---------------------------------- sites ---------------------------------- */

function SitesTab({ data, onRefresh, toast }: { data: AdminData; onRefresh: () => Promise<void>; toast: (k: 'ok' | 'err', t: string) => void }) {
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ id: '', name: '', domain: '', tagline: '', accent: '#38BDF8', accent_2: '#A78BFA' });
  const [busy, setBusy] = useState(false);

  const patch = async (id: string, body: Record<string, unknown>, msg: string) => {
    const r = await api('/api/admin/sites', { method: 'PATCH', body: JSON.stringify({ id, ...body }) });
    toast(r.ok ? 'ok' : 'err', r.ok ? msg : r.error || 'Failed');
    await onRefresh();
  };
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const r = await api('/api/admin/sites', { method: 'POST', body: JSON.stringify({ ...form, enabled: true, position: data.sites.length + 1 }) });
    setBusy(false);
    if (!r.ok) { toast('err', r.error || 'Could not add site'); return; }
    toast('ok', `${form.name} added`);
    setForm({ id: '', name: '', domain: '', tagline: '', accent: '#38BDF8', accent_2: '#A78BFA' }); setAdding(false);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <SectionHead title="Sites" sub="The houses shown on the homepage. Each gets its own Velvet page at /s/<id>.">
        <button type="button" onClick={() => setAdding((v) => !v)} className="signal-gradient inline-flex items-center gap-1.5 rounded-pill px-4 py-2 text-xs font-extrabold text-primary-foreground shadow-glow"><Plus className="size-3.5" aria-hidden /> Add site</button>
      </SectionHead>

      {adding ? (
        <form onSubmit={add} className="panel rounded-card p-5">
          <h3 className="font-display text-lg font-extrabold">New house</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <label className="block"><span className="text-xs font-bold text-foreground-muted">ID (slug)</span><input required value={form.id} onChange={(e) => setForm({ ...form, id: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') })} placeholder="mysite" className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm outline-none focus:border-primary/70" /></label>
            <label className="block"><span className="text-xs font-bold text-foreground-muted">Name</span><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="My Site" className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm outline-none focus:border-primary/70" /></label>
            <label className="block"><span className="text-xs font-bold text-foreground-muted">Domain</span><input required value={form.domain} onChange={(e) => setForm({ ...form, domain: e.target.value.replace(/^https?:\/\//, '').replace(/\/.*$/, '') })} placeholder="mysite.com" className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm outline-none focus:border-primary/70" /></label>
            <label className="block sm:col-span-2"><span className="text-xs font-bold text-foreground-muted">Tagline</span><input value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} placeholder="Short line shown on the house card" className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm outline-none focus:border-primary/70" /></label>
            <div className="flex items-end gap-2">
              <label className="block flex-1"><span className="text-xs font-bold text-foreground-muted">Accent</span><input type="color" value={form.accent} onChange={(e) => setForm({ ...form, accent: e.target.value })} className="mt-1 block h-9 w-full rounded-control border border-line bg-surface-sunken" /></label>
              <label className="block flex-1"><span className="text-xs font-bold text-foreground-muted">Accent 2</span><input type="color" value={form.accent_2} onChange={(e) => setForm({ ...form, accent_2: e.target.value })} className="mt-1 block h-9 w-full rounded-control border border-line bg-surface-sunken" /></label>
            </div>
          </div>
          <p className="mt-3 text-xs text-foreground-subtle">New houses are scraped with the same Browserless pipeline (sitemap + /page/&#123;n&#125; listing). Custom adapters can extend it later.</p>
          <div className="mt-4 flex gap-2"><button disabled={busy} className="signal-gradient rounded-control px-5 py-2 text-sm font-extrabold text-primary-foreground disabled:opacity-60">{busy ? 'Adding…' : 'Add house'}</button><button type="button" onClick={() => setAdding(false)} className="rounded-control border border-line px-4 py-2 text-sm font-semibold text-foreground-muted">Cancel</button></div>
        </form>
      ) : null}

      <div className="grid gap-3 md:grid-cols-2">
        {data.sites.map((s) => (
          <div key={s.id} className="panel rounded-card p-4">
            <div className="flex items-start gap-3">
              <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-white ring-2" style={{ ['--tw-ring-color' as string]: `${s.accent}88` }}>{s.logoUrl ? <img src={s.logoUrl} alt="" className="size-full object-cover" /> : <span className="font-display text-lg font-extrabold" style={{ color: s.accent }}>{s.name.slice(0, 2)}</span>}</span>
              <div className="min-w-0 flex-1">
                <p className="font-display text-lg font-extrabold leading-tight">{s.name} <span className="text-xs font-semibold text-foreground-subtle">/{s.id}</span></p>
                <p className="text-xs text-foreground-subtle">{s.domain} · {formatCompactNumber(s.postCount)} posts · {formatCompactNumber(s.videoCount)} videos</p>
              </div>
              <button type="button" onClick={() => void patch(s.id, { enabled: !s.enabled }, s.enabled ? `${s.name} paused` : `${s.name} enabled`)} className={cn('rounded-pill px-3 py-1 text-[0.65rem] font-bold', s.enabled ? 'bg-success/15 text-success' : 'bg-surface-raised text-foreground-subtle')}>{s.enabled ? 'LIVE' : 'PAUSED'}</button>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-foreground-muted">
              <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-full" style={{ background: `linear-gradient(120deg, ${s.accent}, ${s.accent2})` }} aria-hidden />{s.accent} → {s.accent2}</span>
              <span>·</span><span>last scrape {s.lastScrapedAt ? formatRelativeTime(s.lastScrapedAt) : 'never'}</span>
              <Link href={`/s/${s.id}`} className="ml-auto inline-flex items-center gap-1 font-semibold text-primary hover:underline">Open page <ExternalLink className="size-3" aria-hidden /></Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* --------------------------------- threads --------------------------------- */

function ThreadsAdminTab({ data, onRefresh, toast }: { data: AdminData; onRefresh: (silent?: boolean) => Promise<void>; toast: (k: 'ok' | 'err', t: string) => void }) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'pinned' | 'hidden'>('all');
  const [editing, setEditing] = useState<{ id: string; title: string; body: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const patch = async (id: string, body: Record<string, unknown>, msg: string) => {
    setBusy(id);
    const r = await api('/api/admin/threads', { method: 'PATCH', body: JSON.stringify({ id, ...body }) });
    setBusy(null);
    if (!r.ok) { toast('err', r.error || 'Could not update the thread'); return; }
    toast('ok', msg);
    if (editing?.id === id) setEditing(null);
    await onRefresh(true);
  };
  const remove = async (t: ThreadRow) => {
    if (!window.confirm(`Delete “${t.title}” and all of its replies permanently?`)) return;
    setBusy(t.id);
    const r = await api(`/api/admin/threads?id=${encodeURIComponent(t.id)}`, { method: 'DELETE' });
    setBusy(null);
    if (!r.ok) { toast('err', r.error || 'Could not delete the thread'); return; }
    toast('ok', 'Thread and replies deleted');
    if (editing?.id === t.id) setEditing(null);
    await onRefresh(true);
  };

  const rows = data.threads.filter((t) => {
    if (filter === 'pinned' && !t.pinnedAt) return false;
    if (filter === 'hidden' && t.status === 'published') return false;
    const term = q.trim().toLowerCase();
    return !term || `${t.title} ${t.body} ${t.authorName}`.toLowerCase().includes(term);
  });

  return (
    <div className="space-y-6">
      <SectionHead title="Threads" sub="Moderate the community feed: edit a thread, pin it to the top, hide it or delete it with its replies." />

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="panel flex h-10 min-w-[220px] flex-1 items-center gap-2 rounded-pill px-4">
          <Search className="size-4 text-foreground-subtle" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search threads, authors or text…" aria-label="Search threads" className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {([['all', `All (${data.threads.length})`], ['pinned', 'Pinned'], ['hidden', 'Hidden']] as const).map(([id, label]) => (
            <button key={id} type="button" onClick={() => setFilter(id)} aria-pressed={filter === id} className={cn('chip', filter === id && 'chip-active')}>{label}</button>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-card border border-dashed border-line-strong p-8 text-center text-sm text-foreground-subtle">{data.threads.length === 0 ? 'No member threads yet. Signed-in visitors can start one on /threads.' : 'No threads match this filter.'}</p>
      ) : (
        <div className="space-y-3">
          {rows.map((t) => (
            <div key={t.id} className={cn('panel rounded-card p-4 transition-colors sm:p-5', t.status !== 'published' && 'border-warning/40 bg-warning/[0.04]')}>
              <div className="flex items-start gap-3">
                {t.imageUrl ? <span className="hidden size-16 shrink-0 overflow-hidden rounded-control border border-line bg-surface-sunken sm:block"><img src={t.imageUrl} alt="" className="size-full object-cover" loading="lazy" /></span> : null}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[0.66rem] font-semibold text-foreground-subtle">
                    <span className="font-bold text-foreground-muted">{t.authorName}</span><span aria-hidden>·</span><span suppressHydrationWarning>{formatRelativeTime(t.createdAt)}</span>
                    {t.pinnedAt ? <span className="inline-flex items-center gap-1 rounded-pill bg-brass/15 px-2 py-0.5 text-[0.6rem] font-extrabold text-brass"><Pin className="size-3" aria-hidden /> PINNED</span> : null}
                    {t.status !== 'published' ? <span className="rounded-pill bg-warning/15 px-2 py-0.5 text-[0.6rem] font-extrabold uppercase text-warning">Hidden</span> : null}
                    <span className="rounded-pill bg-surface-raised px-2 py-0.5 text-[0.6rem] font-bold"><MessageCircleIcon /> {t.replyCount} {t.replyCount === 1 ? 'reply' : 'replies'}</span>
                  </div>
                  {editing?.id === t.id ? (
                    <form onSubmit={(e) => { e.preventDefault(); void patch(t.id, { title: editing.title, body: editing.body }, 'Thread updated'); }} className="mt-3 space-y-2.5">
                      <input value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} required minLength={4} maxLength={120} className={inputCls + ' w-full font-semibold'} aria-label="Thread title" />
                      <textarea value={editing.body} onChange={(e) => setEditing({ ...editing, body: e.target.value })} rows={4} maxLength={5000} className={inputCls + ' w-full leading-relaxed'} aria-label="Thread text" />
                      <div className="flex flex-wrap items-center gap-2">
                        <button type="submit" disabled={busy === t.id} className="signal-gradient inline-flex items-center gap-1.5 rounded-control px-4 py-2 text-xs font-extrabold text-primary-foreground shadow-glow disabled:opacity-60">{busy === t.id ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Save className="size-3.5" aria-hidden />} Save changes</button>
                        <button type="button" onClick={() => setEditing(null)} className="rounded-control border border-line px-3 py-2 text-xs font-semibold text-foreground-muted hover:text-foreground">Cancel</button>
                        <span className="text-[0.68rem] text-foreground-subtle">Changes appear on the public thread immediately.</span>
                      </div>
                    </form>
                  ) : (
                    <>
                      <Link href={`/threads/${t.id}`} className="mt-1.5 block font-display text-lg font-extrabold leading-tight tracking-[-0.02em] transition-colors hover:text-primary">{t.title}</Link>
                      <p className="mt-1 line-clamp-2 whitespace-pre-line text-sm leading-relaxed text-foreground-muted">{t.body}</p>
                    </>
                  )}
                </div>
              </div>
              {editing?.id !== t.id ? (
                <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-line/60 pt-3">
                  <button type="button" disabled={busy === t.id} onClick={() => setEditing({ id: t.id, title: t.title, body: t.body })} className="inline-flex items-center gap-1 rounded-pill border border-line px-2.5 py-1 text-[0.66rem] font-bold text-foreground-muted transition-colors hover:border-primary/60 hover:text-foreground disabled:opacity-50"><Pencil className="size-3" aria-hidden /> Edit</button>
                  <button type="button" disabled={busy === t.id} onClick={() => void patch(t.id, { pinned: !t.pinnedAt }, t.pinnedAt ? 'Thread unpinned' : 'Thread pinned to the top')} className={cn('inline-flex items-center gap-1 rounded-pill border px-2.5 py-1 text-[0.66rem] font-bold transition-colors disabled:opacity-50', t.pinnedAt ? 'border-brass/50 bg-brass/10 text-brass hover:bg-brass/15' : 'border-line text-foreground-muted hover:border-brass/60 hover:text-brass')}>{t.pinnedAt ? <PinOff className="size-3" aria-hidden /> : <Pin className="size-3" aria-hidden />} {t.pinnedAt ? 'Unpin' : 'Pin'}</button>
                  <button type="button" disabled={busy === t.id} onClick={() => void patch(t.id, { status: t.status === 'published' ? 'hidden' : 'published' }, t.status === 'published' ? 'Thread hidden' : 'Thread published')} className="rounded-pill border border-line px-2.5 py-1 text-[0.66rem] font-bold text-foreground-muted transition-colors hover:border-primary/60 hover:text-foreground disabled:opacity-50">{t.status === 'published' ? 'Hide' : 'Publish'}</button>
                  <Link href={`/threads/${t.id}`} className="inline-flex items-center gap-1 rounded-pill px-2.5 py-1 text-[0.66rem] font-bold text-foreground-subtle transition-colors hover:text-primary">Open <ExternalLink className="size-3" aria-hidden /></Link>
                  <button type="button" disabled={busy === t.id} onClick={() => void remove(t)} aria-label={`Delete ${t.title}`} className="ml-auto inline-flex items-center gap-1 rounded-pill border border-danger/35 px-2.5 py-1 text-[0.66rem] font-bold text-danger transition-colors hover:bg-danger/10 disabled:opacity-50">{busy === t.id ? <Loader2 className="size-3 animate-spin" aria-hidden /> : <Trash2 className="size-3" aria-hidden />} Delete</button>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function MessageCircleIcon() {
  return <MessagesSquare className="size-3" aria-hidden />;
}

/* ---------------------------------- posts ---------------------------------- */

function PostsTab({ data, onRefresh, toast }: { data: AdminData; onRefresh: () => Promise<void>; toast: (k: 'ok' | 'err', t: string) => void }) {
  const [q, setQ] = useState('');
  const [site, setSite] = useState('');
  const [rows, setRows] = useState<PostRow[]>(data.posts);
  const [busy, setBusy] = useState(false);
  const [lockEdit, setLockEdit] = useState<{ id: string; price: string } | null>(null);
  const [rowBusy, setRowBusy] = useState<string | null>(null);

  const search = useCallback(async () => {
    setBusy(true);
    const params = new URLSearchParams(); if (q.trim()) params.set('q', q.trim()); if (site) params.set('site', site);
    const r = await api<{ posts: Array<Record<string, unknown>> }>(`/api/admin/posts?${params.toString()}`);
    setBusy(false);
    if (r.ok && r.data) setRows(r.data.posts.map((p) => ({ id: String(p.id), siteId: String(p.site_id), siteName: data.sites.find((s) => s.id === String(p.site_id))?.name || String(p.site_id), title: String(p.title), slug: String(p.slug), kind: String(p.kind), thumbnailUrl: p.thumbnail_url ? String(p.thumbnail_url) : null, views: Number(p.views ?? 0), likes: Number(p.likes ?? 0), mediaCount: Number(p.media_count ?? 0), status: String(p.status), locked: Boolean(p.locked), price: Number(p.price ?? 0), publishedAt: p.published_at ? String(p.published_at) : null, scrapedAt: String(p.scraped_at), pinnedAt: p.pinned_at ? String(p.pinned_at) : null })));
  }, [q, site, data.sites]);

  const patch = async (id: string, body: Record<string, unknown>, msg: string) => {
    setRowBusy(id);
    const r = await api('/api/admin/posts', { method: 'PATCH', body: JSON.stringify({ id, ...body }) });
    setRowBusy(null);
    toast(r.ok ? 'ok' : 'err', r.ok ? msg : r.error || 'Failed');
    if (r.ok) {
      setRows((prev) => prev.map((p) => p.id === id ? {
        ...p,
        status: typeof body.status === 'string' ? body.status : p.status,
        pinnedAt: typeof body.pinned === 'boolean' ? (body.pinned ? new Date().toISOString() : null) : p.pinnedAt,
        locked: typeof body.locked === 'boolean' ? body.locked : p.locked,
        price: typeof body.price === 'number' ? body.price : p.price,
      } : p));
    }
    await onRefresh();
  };

  const saveLock = async (id: string) => {
    const price = Math.round(Number(lockEdit?.price));
    if (!Number.isFinite(price) || price < 1) { toast('err', 'Enter a price of at least 1 Kiss'); return; }
    await patch(id, { locked: true, price }, `Locked for ${price} ${price === 1 ? 'Kiss' : 'Kisses'}`);
    setLockEdit(null);
  };

  const remove = async (p: PostRow) => {
    if (!window.confirm(`Delete “${p.title}” permanently? This removes the post and its likes, views and unlocks.`)) return;
    setRowBusy(p.id);
    const r = await api(`/api/admin/posts?id=${encodeURIComponent(p.id)}`, { method: 'DELETE' });
    setRowBusy(null);
    toast(r.ok ? 'ok' : 'err', r.ok ? 'Post deleted' : r.error || 'Could not delete the post');
    if (r.ok) setRows((prev) => prev.filter((x) => x.id !== p.id));
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <SectionHead title="Posts" sub="Moderate the catalogue: pin, hide, lock with a Kisses price, or delete." />
      <form onSubmit={(e) => { e.preventDefault(); void search(); }} className="flex flex-wrap items-center gap-2">
        <div className="panel flex h-10 min-w-[220px] flex-1 items-center gap-2 rounded-pill px-4"><Search className="size-4 text-foreground-subtle" aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title or slug…" className="min-w-0 flex-1 bg-transparent text-sm outline-none" /></div>
        <select value={site} onChange={(e) => setSite(e.target.value)} className="h-10 rounded-pill border border-line bg-surface px-4 text-sm outline-none"><option value="">All houses</option>{data.sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <button disabled={busy} className="signal-gradient h-10 rounded-pill px-5 text-sm font-extrabold text-primary-foreground disabled:opacity-60">{busy ? 'Searching…' : 'Search'}</button>
      </form>

      <div className="panel overflow-hidden rounded-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead><tr className="border-b border-line text-[0.65rem] font-bold uppercase tracking-[0.08em] text-foreground-subtle"><th className="px-4 py-3">Post</th><th className="px-4 py-3">House</th><th className="px-4 py-3 text-right">Media</th><th className="px-4 py-3 text-right">Views</th><th className="px-4 py-3 text-right">Likes</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
            <tbody>
              {rows.length === 0 ? <tr><td colSpan={7} className="px-4 py-8 text-center text-sm text-foreground-subtle">No posts matched.</td></tr> : null}
              {rows.map((p) => (
                <Fragment key={p.id}>
                <tr className="border-b border-line/60 last:border-0">
                  <td className="max-w-[380px] px-4 py-2.5">
                    <div className="flex items-center gap-3">
                      <span className="relative block h-12 w-9 shrink-0 overflow-hidden rounded bg-surface-sunken">{p.thumbnailUrl ? <img src={p.thumbnailUrl} alt="" className="size-full object-cover" loading="lazy" /> : null}</span>
                      <span className="min-w-0"><Link href={`/watch/${p.id}`} className="line-clamp-2 text-[0.8rem] font-semibold leading-tight hover:text-primary">{p.title}</Link><span className="mt-0.5 block text-[0.66rem] text-foreground-subtle">{p.kind} · {p.publishedAt ? formatRelativeTime(p.publishedAt) : 'no date'}</span></span>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-xs">{data.sites.find((s) => s.id === p.siteId)?.name || p.siteId}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{p.mediaCount}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{formatCompactNumber(p.views)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{formatCompactNumber(p.likes)}</td>
                  <td className="px-4 py-2.5">
                    <span className={cn('rounded-pill px-2 py-0.5 text-[0.62rem] font-bold uppercase', p.status === 'published' ? 'bg-success/15 text-success' : 'bg-surface-raised text-foreground-subtle')}>{p.status}</span>
                    {p.pinnedAt ? <span className="ml-1 rounded-pill bg-brass/15 px-2 py-0.5 text-[0.62rem] font-bold text-brass">PINNED</span> : null}
                    {p.locked ? <span className="ml-1 inline-flex items-center gap-1 rounded-pill bg-primary/15 px-2 py-0.5 align-middle text-[0.62rem] font-bold text-primary"><KissIcon className="size-3" />{p.price} LOCKED</span> : null}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center justify-end gap-1.5">
                      <button type="button" title={p.pinnedAt ? 'Unpin' : 'Pin to homepage'} disabled={rowBusy === p.id} onClick={() => void patch(p.id, { pinned: !p.pinnedAt }, p.pinnedAt ? 'Unpinned' : 'Pinned to homepage')} className="grid size-7 place-items-center rounded-full text-foreground-subtle hover:bg-surface-raised hover:text-brass disabled:opacity-50">{p.pinnedAt ? <PinOff className="size-3.5" aria-hidden /> : <Pin className="size-3.5" aria-hidden />}</button>
                      {p.locked ? (
                        <>
                          <button type="button" disabled={rowBusy === p.id} onClick={() => setLockEdit({ id: p.id, price: String(p.price || 10) })} className="rounded-pill border border-primary/40 px-2.5 py-1 text-[0.66rem] font-bold text-primary hover:bg-primary/10 disabled:opacity-50">Price</button>
                          <button type="button" disabled={rowBusy === p.id} title="Unlock this post" onClick={() => void patch(p.id, { locked: false }, 'Post unlocked')} className="grid size-7 place-items-center rounded-full text-foreground-subtle hover:bg-surface-raised hover:text-primary disabled:opacity-50"><LockOpen className="size-3.5" aria-hidden /></button>
                        </>
                      ) : (
                        <button type="button" disabled={rowBusy === p.id} title="Lock this post behind a Kisses price" onClick={() => setLockEdit({ id: p.id, price: '10' })} className="grid size-7 place-items-center rounded-full text-foreground-subtle hover:bg-primary/15 hover:text-primary disabled:opacity-50"><Lock className="size-3.5" aria-hidden /></button>
                      )}
                      <button type="button" disabled={rowBusy === p.id} onClick={() => void patch(p.id, { status: p.status === 'published' ? 'hidden' : 'published' }, p.status === 'published' ? 'Post hidden' : 'Post restored')} className="rounded-pill border border-line px-2.5 py-1 text-[0.66rem] font-bold text-foreground-muted hover:text-foreground disabled:opacity-50">{p.status === 'published' ? 'Hide' : 'Restore'}</button>
                      <button type="button" title="Delete this post" aria-label={`Delete ${p.title}`} disabled={rowBusy === p.id} onClick={() => void remove(p)} className="grid size-7 place-items-center rounded-full text-foreground-subtle hover:bg-danger/15 hover:text-danger disabled:opacity-50">{rowBusy === p.id ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Trash2 className="size-3.5" aria-hidden />}</button>
                    </div>
                  </td>
                </tr>
                {lockEdit?.id === p.id ? (
                  <tr className="border-b border-line/60 bg-surface-sunken/60">
                    <td colSpan={7} className="px-4 py-3">
                      <form onSubmit={(e) => { e.preventDefault(); void saveLock(p.id); }} className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground-muted"><KissIcon className="size-4" /> Price in Kisses</span>
                        <input type="number" min={1} max={100000} value={lockEdit.price} onChange={(e) => setLockEdit({ id: p.id, price: e.target.value })} autoFocus className={inputCls + ' w-28'} aria-label="Kisses price" />
                        <button type="submit" className="signal-gradient inline-flex items-center gap-1.5 rounded-control px-4 py-2 text-xs font-extrabold text-primary-foreground shadow-glow"><Lock className="size-3.5" aria-hidden /> Lock post</button>
                        <button type="button" onClick={() => setLockEdit(null)} className="rounded-control border border-line px-3 py-2 text-xs font-semibold text-foreground-muted">Cancel</button>
                        <span className="text-[0.68rem] text-foreground-subtle">Locked posts show a paywall on the watch page; members pay once with Kisses to unlock.</span>
                      </form>
                    </td>
                  </tr>
                ) : null}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------- users ---------------------------------- */

function UsersTab({ data, onRefresh, toast }: { data: AdminData; onRefresh: (silent?: boolean) => Promise<void>; toast: (k: 'ok' | 'err', t: string) => void }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'member' | 'admin' | 'suspended'>('all');
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState({ displayName: '', email: '', role: 'member' as 'member' | 'admin', kisses: '', password: '' });
  const [rowBusy, setRowBusy] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const openEditor = (u: UserRow) => {
    if (editing === u.id) { setEditing(null); return; }
    setEditing(u.id);
    setDraft({ displayName: u.displayName, email: u.email, role: u.role, kisses: String(u.kisses ?? 0), password: '' });
    setShowPassword(false);
  };

  const save = async (u: UserRow) => {
    if (rowBusy) return;
    const body: Record<string, unknown> = { id: u.id };
    const name = draft.displayName.trim();
    if (!name) { toast('err', 'Display name cannot be empty.'); return; }
    if (name !== u.displayName) body.displayName = name;
    const email = draft.email.trim().toLowerCase();
    if (!email) { toast('err', 'Email cannot be empty.'); return; }
    if (email !== u.email.toLowerCase()) body.email = email;
    if (draft.role !== u.role) body.role = draft.role;
    const kissesNum = Number(draft.kisses);
    if (draft.kisses.trim() === '' || !Number.isFinite(kissesNum) || kissesNum < 0) { toast('err', 'Enter a Kisses balance of 0 or more.'); return; }
    if (Math.round(kissesNum) !== Number(u.kisses ?? 0)) body.kissesSet = Math.round(kissesNum);
    if (draft.password) {
      if (draft.password.length < 8) { toast('err', 'New password needs at least 8 characters.'); return; }
      body.password = draft.password;
    }
    if (Object.keys(body).length === 1) { toast('err', 'Nothing changed yet.'); return; }
    setRowBusy(u.id);
    const r = await api<{ notice?: string }>('/api/admin/users', { method: 'PATCH', body: JSON.stringify(body) });
    setRowBusy(null);
    if (!r.ok) { toast('err', r.error || 'Could not update the account'); return; }
    toast('ok', `${u.displayName} updated${body.password ? ' · password changed' : ''}`);
    setEditing(null);
    await onRefresh(true);
  };

  const adjustKisses = async (u: UserRow, delta: number) => {
    if (rowBusy) return;
    setRowBusy(u.id);
    const r = await api('/api/admin/users', { method: 'PATCH', body: JSON.stringify({ id: u.id, kissesDelta: delta }) });
    setRowBusy(null);
    toast(r.ok ? 'ok' : 'err', r.ok ? `${delta > 0 ? 'Gifted' : 'Removed'} ${Math.abs(delta)} ${Math.abs(delta) === 1 ? 'Kiss' : 'Kisses'} ${delta > 0 ? 'to' : 'from'} ${u.displayName}` : r.error || 'Failed');
    await onRefresh(true);
  };

  const toggleSuspend = async (u: UserRow) => {
    const next = !u.suspended;
    if (next && !window.confirm(`Suspend ${u.displayName}? They are signed out everywhere and cannot sign in until reactivated.`)) return;
    setRowBusy(u.id);
    const r = await api('/api/admin/users', { method: 'PATCH', body: JSON.stringify({ id: u.id, suspended: next }) });
    setRowBusy(null);
    toast(r.ok ? 'ok' : 'err', r.ok ? (next ? `${u.displayName} suspended` : `${u.displayName} reactivated`) : r.error || 'Failed');
    await onRefresh(true);
  };

  const remove = async (u: UserRow) => {
    if (!window.confirm(`Delete ${u.displayName} (${u.email}) permanently from the database? Their likes, unlocks, Kisses history and sessions are removed too. This cannot be undone.`)) return;
    setRowBusy(u.id);
    const r = await api(`/api/admin/users?id=${encodeURIComponent(u.id)}`, { method: 'DELETE' });
    setRowBusy(null);
    toast(r.ok ? 'ok' : 'err', r.ok ? `${u.displayName} deleted from the database` : r.error || 'Failed');
    if (r.ok && editing === u.id) setEditing(null);
    await onRefresh(true);
  };

  const users = data.users.filter((u) => {
    if (filter === 'admin' && u.role !== 'admin') return false;
    if (filter === 'suspended' && !u.suspended) return false;
    if (filter === 'member' && u.role !== 'member') return false;
    const q = query.trim().toLowerCase();
    if (q && !`${u.displayName} ${u.email}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const suspendedCount = data.users.filter((u) => u.suspended).length;

  return (
    <div className="space-y-6">
      <SectionHead title="Users" sub="Full control over every account: edit names, emails and passwords, set Kisses balances, change roles, suspend or delete.">
        <div className="flex items-center gap-2 text-xs font-bold text-foreground-muted">
          <span className="rounded-pill border border-line bg-surface/70 px-3 py-1.5">{data.users.length} {data.users.length === 1 ? 'account' : 'accounts'}</span>
          {suspendedCount > 0 ? <span className="rounded-pill border border-warning/40 bg-warning/10 px-3 py-1.5 text-warning">{suspendedCount} suspended</span> : null}
        </div>
      </SectionHead>
      {data.userError ? <p className="rounded-card border border-danger/40 bg-danger/10 p-4 text-sm text-danger">Could not load accounts: {data.userError}</p> : null}

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="panel flex h-10 min-w-[220px] flex-1 items-center gap-2 rounded-pill px-4">
          <Search className="size-4 text-foreground-subtle" aria-hidden />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or email…" aria-label="Search users" className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
          {query ? <button type="button" onClick={() => setQuery('')} aria-label="Clear user search" className="grid size-6 place-items-center rounded-full text-foreground-subtle hover:text-foreground"><X className="size-3.5" aria-hidden /></button> : null}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {([['all', 'All'], ['member', 'Members'], ['admin', 'Admins'], ['suspended', 'Suspended']] as const).map(([id, label]) => (
            <button key={id} type="button" onClick={() => setFilter(id)} aria-pressed={filter === id} className={cn('chip', filter === id && 'chip-active')}>{label}</button>
          ))}
        </div>
      </div>

      {users.length === 0 ? (
        <p className="rounded-card border border-dashed border-line-strong p-8 text-center text-sm text-foreground-subtle">{data.users.length === 0 ? 'No accounts yet.' : 'No accounts match this filter.'}</p>
      ) : (
        <div className="space-y-3">
          {users.map((u) => (
            <div key={u.id} className={cn('panel rounded-card p-4 transition-colors', u.suspended && 'border-warning/40 bg-warning/[0.04]')}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className={cn('grid size-10 shrink-0 place-items-center rounded-full font-display text-sm font-extrabold', u.role === 'admin' ? 'bg-brass/15 text-brass' : 'bg-surface-raised text-foreground-muted')}>{u.displayName.slice(0, 1).toUpperCase() || '?'}</span>
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-1.5 font-semibold">
                      <span className="truncate">{u.displayName}</span>
                      <span className={cn('rounded-pill px-2 py-0.5 text-[0.58rem] font-bold uppercase', u.role === 'admin' ? 'bg-brass/15 text-brass' : 'bg-surface-raised text-foreground-muted')}>{u.role}</span>
                      {u.suspended ? <span className="rounded-pill bg-warning/15 px-2 py-0.5 text-[0.58rem] font-bold uppercase text-warning">Suspended</span> : null}
                    </p>
                    <p className="truncate text-xs text-foreground-subtle">{u.email}</p>
                    <p className="mt-0.5 text-[0.66rem] text-foreground-subtle">Joined {formatDateTime(u.createdAt)} · last sign-in {u.lastLoginAt ? formatRelativeTime(u.lastLoginAt) : 'never'} · {u.sessions} active {u.sessions === 1 ? 'session' : 'sessions'}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1.5 rounded-pill border border-primary/30 bg-primary/[0.08] px-3 py-1.5 text-sm font-extrabold tabular-nums"><KissIcon className="size-4" />{u.kisses ?? 0}</span>
                  <button type="button" title="Remove 25 Kisses" disabled={rowBusy === u.id} onClick={() => void adjustKisses(u, -25)} className="grid h-8 min-w-9 place-items-center rounded-full border border-line px-2 text-xs font-extrabold text-foreground-muted transition-colors hover:border-danger/50 hover:text-danger disabled:opacity-50">−25</button>
                  <button type="button" title="Gift 25 Kisses" disabled={rowBusy === u.id} onClick={() => void adjustKisses(u, 25)} className="grid h-8 min-w-9 place-items-center rounded-full border border-line px-2 text-xs font-extrabold text-foreground-muted transition-colors hover:border-primary/60 hover:text-primary disabled:opacity-50">+25</button>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-line/60 pt-3">
                <button type="button" disabled={rowBusy === u.id} onClick={() => openEditor(u)} className={cn('inline-flex items-center gap-1 rounded-pill border px-2.5 py-1 text-[0.66rem] font-bold transition-colors disabled:opacity-50', editing === u.id ? 'border-primary/60 bg-primary/10 text-primary' : 'border-line text-foreground-muted hover:border-primary/60 hover:text-foreground')}><Pencil className="size-3" aria-hidden /> {editing === u.id ? 'Close editor' : 'Edit account'}</button>
                <button type="button" disabled={rowBusy === u.id} onClick={() => void toggleSuspend(u)} className={cn('inline-flex items-center gap-1 rounded-pill border px-2.5 py-1 text-[0.66rem] font-bold transition-colors disabled:opacity-50', u.suspended ? 'border-success/40 text-success hover:bg-success/10' : 'border-line text-foreground-muted hover:border-warning/60 hover:text-warning')}>{u.suspended ? <><UserCheck className="size-3" aria-hidden /> Reactivate</> : <><UserX className="size-3" aria-hidden /> Suspend</>}</button>
                <button type="button" disabled={rowBusy === u.id} onClick={() => void remove(u)} className="ml-auto inline-flex items-center gap-1 rounded-pill border border-danger/35 px-2.5 py-1 text-[0.66rem] font-bold text-danger transition-colors hover:bg-danger/10 disabled:opacity-50">{rowBusy === u.id ? <Loader2 className="size-3 animate-spin" aria-hidden /> : <Trash2 className="size-3" aria-hidden />} Delete from database</button>
              </div>

              {editing === u.id ? (
                <form onSubmit={(e) => { e.preventDefault(); void save(u); }} className="mt-3 grid gap-3 rounded-control border border-line bg-surface-sunken/70 p-4 sm:grid-cols-2">
                  <label className="block"><span className="text-xs font-bold text-foreground-muted">Display name</span><input value={draft.displayName} onChange={(e) => setDraft({ ...draft, displayName: e.target.value })} required maxLength={40} className={inputCls + ' mt-1 w-full'} /></label>
                  <label className="block"><span className="text-xs font-bold text-foreground-muted">Email (sign-in)</span><input type="email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} required className={inputCls + ' mt-1 w-full'} /></label>
                  <label className="block"><span className="text-xs font-bold text-foreground-muted">Role</span>
                    <select value={draft.role} onChange={(e) => setDraft({ ...draft, role: e.target.value as 'member' | 'admin' })} className={inputCls + ' mt-1 w-full'}>
                      <option value="member">Member</option>
                      <option value="admin">Admin</option>
                    </select>
                  </label>
                  <label className="block"><span className="text-xs font-bold text-foreground-muted">Kisses balance</span><input type="number" min={0} max={10000000} value={draft.kisses} onChange={(e) => setDraft({ ...draft, kisses: e.target.value })} className={inputCls + ' mt-1 w-full'} /></label>
                  <label className="block sm:col-span-2"><span className="text-xs font-bold text-foreground-muted">New password <span className="font-normal text-foreground-subtle">(leave empty to keep the current one · 8+ characters)</span></span>
                    <span className="relative mt-1 block">
                      <input type={showPassword ? 'text' : 'password'} value={draft.password} onChange={(e) => setDraft({ ...draft, password: e.target.value })} autoComplete="new-password" placeholder="••••••••" className={inputCls + ' w-full pr-10'} />
                      <button type="button" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-full text-foreground-subtle hover:text-foreground">{showPassword ? <EyeOff className="size-3.5" aria-hidden /> : <Eye className="size-3.5" aria-hidden />}</button>
                    </span>
                  </label>
                  <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
                    <button type="submit" disabled={rowBusy === u.id} className="signal-gradient inline-flex items-center gap-1.5 rounded-control px-5 py-2 text-xs font-extrabold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5 disabled:opacity-60">{rowBusy === u.id ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Save className="size-3.5" aria-hidden />} Save changes</button>
                    <button type="button" onClick={() => setEditing(null)} className="rounded-control border border-line px-4 py-2 text-xs font-semibold text-foreground-muted hover:text-foreground">Cancel</button>
                    <span className="text-[0.68rem] text-foreground-subtle">Changes apply immediately; a password reset changes the sign-in password right away.</span>
                  </div>
                </form>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* --------------------------------- settings -------------------------------- */

function SettingsTab({ data, onRefresh, toast }: { data: AdminData; onRefresh: (silent?: boolean) => Promise<void>; toast: (k: 'ok' | 'err', t: string) => void }) {
  const [form, setForm] = useState<Record<string, string>>(data.settings);
  useEffect(() => { setForm((f) => ({ ...f, ...data.settings })); }, [data.settings]);
  const [busy, setBusy] = useState(false);
  const [bgBusy, setBgBusy] = useState(false);
  const [bgProgress, setBgProgress] = useState<string | null>(null);
  const bgInput = useRef<HTMLInputElement | null>(null);
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const [maintenanceBusy, setMaintenanceBusy] = useState(false);
  const [heroBusy, setHeroBusy] = useState(false);
  const [leaderboardBusy, setLeaderboardBusy] = useState(false);
  const [safeBusy, setSafeBusy] = useState<'videos' | 'live' | null>(null);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const r = await api('/api/admin/settings', { method: 'PUT', body: JSON.stringify(form) });
    setBusy(false);
    toast(r.ok ? 'ok' : 'err', r.ok ? 'Settings saved' : r.error || 'Failed');
    await onRefresh(true);
  };
  const applyMaintenance = async (next: boolean) => {
    set('maintenance_mode', next ? '1' : '0');
    setMaintenanceBusy(true);
    const r = await api('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({ maintenance_mode: next ? '1' : '0', maintenance_message: form.maintenance_message || '' }),
    });
    setMaintenanceBusy(false);
    toast(r.ok ? 'ok' : 'err', r.ok ? (next ? 'Maintenance mode ON — visitors now see the maintenance screen' : 'Maintenance mode OFF — the site is public again') : r.error || 'Failed');
    await onRefresh(true);
  };
  const applyHero = async (next: boolean) => {
    set('hero_enabled', next ? '1' : '0');
    setHeroBusy(true);
    const r = await api('/api/admin/settings', { method: 'PUT', body: JSON.stringify({ hero_enabled: next ? '1' : '0' }) });
    setHeroBusy(false);
    toast(r.ok ? 'ok' : 'err', r.ok ? (next ? 'Landing hero ON — the showcase is back at the top of the home page' : 'Landing hero OFF — the cards now start right at the top') : r.error || 'Failed');
    await onRefresh(true);
  };

  const applySafeMode = async (key: 'safe_mode_videos' | 'safe_mode_live', next: boolean) => {
    set(key, next ? '1' : '0');
    const which = key === 'safe_mode_videos' ? 'videos' : 'live';
    setSafeBusy(which);
    const r = await api('/api/admin/settings', { method: 'PUT', body: JSON.stringify({ [key]: next ? '1' : '0' }) });
    setSafeBusy(null);
    const what = which === 'videos' ? 'Videos' : 'Live';
    toast(r.ok ? 'ok' : 'err', r.ok
      ? (next ? `Safe mode ON for ${what} — real content is hidden, sample cards are shown` : `Safe mode OFF for ${what} — real content is back`)
      : r.error || 'Failed');
    await onRefresh(true);
  };

  const applyLeaderboard = async (next: boolean) => {
    set('arena_leaderboard_enabled', next ? '1' : '0');
    setLeaderboardBusy(true);
    const r = await api('/api/admin/settings', { method: 'PUT', body: JSON.stringify({ arena_leaderboard_enabled: next ? '1' : '0' }) });
    setLeaderboardBusy(false);
    toast(r.ok ? 'ok' : 'err', r.ok ? (next ? 'Arena leaderboard ON — top duelists and the weekly board are public' : 'Arena leaderboard OFF — the public boards are hidden') : r.error || 'Failed');
    await onRefresh(true);
  };

  const uploadBg = async (file: File) => {
    if (!file) return;
    if (file.size > 100 * 1024 * 1024) { toast('err', 'Max file size is 100 MB'); return; }
    const isVideo = file.type.startsWith('video/');
    setBgBusy(true); setBgProgress(`Uploading ${isVideo ? 'video' : 'photo'} (${(file.size / 1048576).toFixed(1)} MB)…`);
    try {
      const fd = new FormData(); fd.append('file', file);
      const r = await api<{ type: string; url: string }>('/api/admin/theme-bg', { method: 'POST', body: fd });
      if (!r.ok || !r.data) { toast('err', r.error || 'Upload failed'); return; }
      setBgProgress(null);
      toast('ok', `${isVideo ? 'Background video' : 'Background photo'} set`);
      set('theme_bg_type', r.data.type); set('theme_bg_url', r.data.url);
      await onRefresh(true);
    } finally { setBgBusy(false); setBgProgress(null); }
  };
  const clearBg = async () => {
    setBgBusy(true);
    const r = await api('/api/admin/theme-bg', { method: 'POST', body: JSON.stringify({ clear: true }) });
    setBgBusy(false);
    if (!r.ok) { toast('err', r.error || 'Failed'); return; }
    toast('ok', 'Background cleared');
    set('theme_bg_type', ''); set('theme_bg_url', ''); set('theme_bg_poster', '');
    await onRefresh(true);
  };

  const bgType = form.theme_bg_type || '';
  const bgUrl = form.theme_bg_url || '';
  const maintenance = form.maintenance_mode === '1';
  const heroOn = form.hero_enabled !== '0';
  const leaderboardOn = form.arena_leaderboard_enabled !== '0';
  const safeVideosOn = form.safe_mode_videos === '1';
  const safeLiveOn = form.safe_mode_live === '1';

  return (
    <form onSubmit={save} className="space-y-6">
      <SectionHead title="Settings" sub="Safe mode, the landing hero, arena leaderboard, maintenance mode, backdrop, copy and the AI companion." />

      {/* ── Safe mode (build without explicit media) ─────────────────────── */}
      <div className={cn('rounded-card border p-5 transition-colors', safeVideosOn || safeLiveOn ? 'border-success/45 bg-success/[0.04]' : 'border-line bg-surface')}>
        <h3 className="inline-flex items-center gap-2 font-display text-lg font-extrabold"><ShieldCheck className="size-4 text-success" aria-hidden /> Safe mode — build without explicit media</h3>
        <p className="mt-1 text-sm text-foreground-muted">When on, every real video, thumbnail and live room is hidden. A few sample cards with random, generated thumbnails take their place — so the site can be built, hosted or reviewed with no explicit images. Both switches apply immediately.</p>
        <label className="mt-4 flex items-center justify-between gap-3 rounded-control border border-line bg-surface-sunken px-4 py-3">
          <span>
            <span className="block text-sm font-semibold">Videos &amp; thumbnails</span>
            <span className="block text-xs text-foreground-subtle">
              {safeVideosOn
                ? 'ON — real videos are hidden. Only 8 sample cards with random thumbnails remain; watch pages show a sample screen.'
                : 'OFF — real posts, thumbnails and players are shown.'} The switch applies immediately.
            </span>
          </span>
          <button type="button" role="switch" aria-checked={safeVideosOn} disabled={safeBusy === 'videos'} onClick={() => void applySafeMode('safe_mode_videos', !safeVideosOn)} className={cn('relative h-6 w-11 shrink-0 rounded-pill transition-colors disabled:opacity-60', safeVideosOn ? 'bg-success' : 'bg-line-strong')}>
            <span className={cn('absolute top-0.5 size-5 rounded-full bg-white shadow transition-transform', safeVideosOn ? 'translate-x-[1.375rem]' : 'translate-x-0.5')} />
            {safeBusy === 'videos' ? <Loader2 className="absolute inset-0 m-auto size-3 animate-spin text-white" aria-hidden /> : null}
          </button>
        </label>
        <label className="mt-3 flex items-center justify-between gap-3 rounded-control border border-line bg-surface-sunken px-4 py-3">
          <span>
            <span className="block text-sm font-semibold">Live section</span>
            <span className="block text-xs text-foreground-subtle">
              {safeLiveOn
                ? 'ON — real live rooms are hidden. 8 sample rooms with random thumbnails remain; streams do not play.'
                : 'OFF — real Stripchat rooms and streams are shown.'} The switch applies immediately.
            </span>
          </span>
          <button type="button" role="switch" aria-checked={safeLiveOn} disabled={safeBusy === 'live'} onClick={() => void applySafeMode('safe_mode_live', !safeLiveOn)} className={cn('relative h-6 w-11 shrink-0 rounded-pill transition-colors disabled:opacity-60', safeLiveOn ? 'bg-success' : 'bg-line-strong')}>
            <span className={cn('absolute top-0.5 size-5 rounded-full bg-white shadow transition-transform', safeLiveOn ? 'translate-x-[1.375rem]' : 'translate-x-0.5')} />
            {safeBusy === 'live' ? <Loader2 className="absolute inset-0 m-auto size-3 animate-spin text-white" aria-hidden /> : null}
          </button>
        </label>
      </div>

      {/* ── Landing hero toggle ──────────────────────────────────────────── */}
      <div className={cn('rounded-card border p-5 transition-colors', heroOn ? 'border-line bg-surface' : 'border-brass/40 bg-brass/[0.04]')}>
        <h3 className="inline-flex items-center gap-2 font-display text-lg font-extrabold"><Sparkles className="size-4 text-accent" aria-hidden /> Landing page hero</h3>
        <p className="mt-1 text-sm text-foreground-muted">The big showcase at the top of the home page: kinetic photo deck, headline and slogan. Hide it to move the house cards straight up to the top of the page.</p>
        <label className="mt-4 flex items-center justify-between gap-3 rounded-control border border-line bg-surface-sunken px-4 py-3">
          <span><span className="block text-sm font-semibold">Show the hero showcase on the home page</span><span className="block text-xs text-foreground-subtle">{heroOn ? 'ON — visitors see the hero first, then the cards.' : 'OFF — visitors land straight on the cards.'} The switch applies immediately.</span></span>
          <button type="button" role="switch" aria-checked={heroOn} disabled={heroBusy} onClick={() => void applyHero(!heroOn)} className={cn('relative h-6 w-11 shrink-0 rounded-pill transition-colors disabled:opacity-60', heroOn ? 'bg-primary' : 'bg-line-strong')}>
            <span className={cn('absolute top-0.5 size-5 rounded-full bg-white shadow transition-transform', heroOn ? 'translate-x-[1.375rem]' : 'translate-x-0.5')} />
            {heroBusy ? <Loader2 className="absolute inset-0 m-auto size-3 animate-spin text-white" aria-hidden /> : null}
          </button>
        </label>
        <p className="mt-2 text-[0.7rem] text-foreground-subtle">Deck images live in <code className="rounded bg-surface-sunken px-1 py-0.5">public/showcase/</code> and are listed in <code className="rounded bg-surface-sunken px-1 py-0.5">public/showcase/manifest.json</code>.</p>
      </div>

      {/* ── Arena leaderboard toggle ─────────────────────────────────────── */}
      <div className={cn('rounded-card border p-5 transition-colors', leaderboardOn ? 'border-line bg-surface' : 'border-brass/40 bg-brass/[0.04]')}>
        <h3 className="inline-flex items-center gap-2 font-display text-lg font-extrabold"><Trophy className="size-4 text-brass" aria-hidden /> Arena leaderboard</h3>
        <p className="mt-1 text-sm text-foreground-muted">Controls the public top-duelists board on the Arena page, the weekly leaderboard in the Jiggle Duel lobby and the weekly Kisses winners list. Payouts still run every Monday even while the board is hidden.</p>
        <label className="mt-4 flex items-center justify-between gap-3 rounded-control border border-line bg-surface-sunken px-4 py-3">
          <span><span className="block text-sm font-semibold">Show the public Arena leaderboard</span><span className="block text-xs text-foreground-subtle">{leaderboardOn ? 'ON — top duelists and the weekly board are visible to everyone.' : 'OFF — both public boards are hidden; games and weekly payouts keep working.'} The switch applies immediately.</span></span>
          <button type="button" role="switch" aria-checked={leaderboardOn} disabled={leaderboardBusy} onClick={() => void applyLeaderboard(!leaderboardOn)} className={cn('relative h-6 w-11 shrink-0 rounded-pill transition-colors disabled:opacity-60', leaderboardOn ? 'bg-primary' : 'bg-line-strong')}>
            <span className={cn('absolute top-0.5 size-5 rounded-full bg-white shadow transition-transform', leaderboardOn ? 'translate-x-[1.375rem]' : 'translate-x-0.5')} />
            {leaderboardBusy ? <Loader2 className="absolute inset-0 m-auto size-3 animate-spin text-white" aria-hidden /> : null}
          </button>
        </label>
      </div>

      {/* ── Maintenance mode ─────────────────────────────────────────────── */}
      <div className={cn('rounded-card border p-5 transition-colors', maintenance ? 'border-warning/50 bg-warning/5' : 'border-line bg-surface')}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="inline-flex items-center gap-2 font-display text-lg font-extrabold"><Wrench className={cn('size-4', maintenance ? 'text-warning' : 'text-foreground-muted')} aria-hidden /> Maintenance mode</h3>
            <p className="mt-1 text-sm text-foreground-muted">When on, every visitor sees the maintenance screen instead of the site. You (signed in to admin) still see the site with a warning banner.</p>
          </div>
          <a href="/maintenance" target="_blank" rel="noopener noreferrer" className="rounded-pill border border-line px-3 py-1.5 text-xs font-bold text-foreground-muted transition-colors hover:border-primary/60 hover:text-foreground">Preview screen</a>
        </div>
        <label className="mt-4 flex items-center justify-between gap-3 rounded-control border border-line bg-surface-sunken px-4 py-3">
          <span><span className="block text-sm font-semibold">Enable maintenance mode</span><span className="block text-xs text-foreground-subtle">{maintenance ? 'LIVE — visitors see the maintenance screen right now.' : 'Off — the site is public.'} The switch applies immediately.</span></span>
          <button type="button" role="switch" aria-checked={maintenance} disabled={maintenanceBusy} onClick={() => void applyMaintenance(!maintenance)} className={cn('relative h-6 w-11 shrink-0 rounded-pill transition-colors disabled:opacity-60', maintenance ? 'bg-warning' : 'bg-line-strong')}>
            <span className={cn('absolute top-0.5 size-5 rounded-full bg-white shadow transition-transform', maintenance ? 'translate-x-[1.375rem]' : 'translate-x-0.5')} />
          </button>
        </label>
        <label className="mt-3 block"><span className="text-xs font-bold text-foreground-muted">Message shown on the maintenance screen</span><input value={form.maintenance_message || ''} onChange={(e) => set('maintenance_message', e.target.value)} className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm outline-none focus:border-primary/70" /></label>
        <p className="mt-2 text-[0.7rem] text-foreground-subtle">Edit the message and press <b>Save settings</b> below to update it; the on/off switch saves itself instantly.</p>
      </div>

      {/* ── Theme background ──────────────────────────────────────────────── */}
      <div className="panel rounded-card p-5">
        <h3 className="inline-flex items-center gap-2 font-display text-lg font-extrabold"><Palette className="size-4 text-primary" aria-hidden /> Theme background</h3>
        <p className="mt-1 text-sm text-foreground-muted">A video or photo that <b>replaces the whole site backdrop</b> — edge to edge, behind every card and title, while the page scrolls over it. Videos <b>loop seamlessly</b> (cross-faded seam, no restart flash). Max 100 MB. A shader adds a film look and the dim slider keeps text readable.</p>

        <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_1.1fr]">
          {/* current preview */}
          <div className="relative aspect-video overflow-hidden rounded-control border border-line bg-surface-sunken">
            {bgUrl ? (
              bgType === 'video'
                ? <video src={bgUrl} muted loop autoPlay playsInline className="absolute inset-0 size-full object-cover" />
                : <img src={bgUrl} alt="Theme background preview" className="absolute inset-0 size-full object-cover" />
            ) : (
              <div className="absolute inset-0 grid place-items-center text-center text-xs text-foreground-subtle"><span><ImageIcon className="mx-auto mb-1 size-5" aria-hidden />No custom background<br />default velvet aurora is showing</span></div>
            )}
            {bgUrl ? <span className="absolute left-2 top-2 rounded-pill bg-black/70 px-2 py-0.5 text-[0.62rem] font-bold uppercase tracking-wider text-white">{bgType === 'video' ? 'Video' : 'Photo'} backdrop</span> : null}
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <input ref={bgInput} type="file" accept="video/mp4,video/webm,video/quicktime,video/ogg,image/jpeg,image/png,image/webp,image/avif,image/gif" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadBg(f); e.target.value = ''; }} />
              <button type="button" disabled={bgBusy} onClick={() => bgInput.current?.click()} className="signal-gradient inline-flex items-center gap-1.5 rounded-control px-4 py-2 text-sm font-extrabold text-primary-foreground shadow-glow disabled:opacity-60">
                {bgBusy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Upload className="size-4" aria-hidden />} {bgBusy ? 'Uploading…' : 'Upload video or photo'}
              </button>
              {bgUrl ? <button type="button" disabled={bgBusy} onClick={() => void clearBg()} className="rounded-control border border-line px-4 py-2 text-sm font-semibold text-foreground-muted hover:border-danger/60 hover:text-danger disabled:opacity-60">Remove background</button> : null}
            </div>
            {bgProgress ? <p className="text-xs font-semibold text-primary">{bgProgress}</p> : null}
            <p className="text-[0.7rem] text-foreground-subtle">Video: MP4 / WebM / MOV / OGG · Photo: JPG / PNG / WebP / AVIF / GIF · up to 100 MB</p>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block"><span className="text-xs font-bold text-foreground-muted">Shader</span>
                <select value={form.theme_bg_shader || 'aurora'} onChange={(e) => set('theme_bg_shader', e.target.value)} className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm outline-none focus:border-primary/70">
                  <option value="aurora">Aurora — coloured glow blend</option>
                  <option value="noir">Noir — desaturated film look</option>
                  <option value="ember">Ember — warm sunset burn</option>
                  <option value="none">None — raw media, no filter</option>
                </select>
              </label>
              <label className="block"><span className="text-xs font-bold text-foreground-muted">Darkness — {form.theme_bg_dim || '55'}%</span>
                <input type="range" min={0} max={90} value={Number(form.theme_bg_dim || 55)} onChange={(e) => set('theme_bg_dim', e.target.value)} className="mt-3 w-full accent-[hsl(var(--primary))]" />
              </label>
            </div>
            <p className="text-[0.7rem] text-foreground-subtle">Upload sets the background immediately; shader &amp; darkness apply when you press <b>Save settings</b>.</p>
          </div>
        </div>
      </div>

      {/* ── AI companion copy ────────────────────────────────────────────── */}
      <div className="panel rounded-card p-5">
        <h3 className="inline-flex items-center gap-2 font-display text-lg font-extrabold"><Bot className="size-4 text-accent" aria-hidden /> AI companion</h3>
        <p className="mt-1 text-sm text-foreground-muted">The floating chat girl on the site. Providers and models are managed in the <b>AI companion</b> section of the sidebar.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="flex items-center justify-between gap-3 rounded-control border border-line bg-surface-sunken px-4 py-3">
            <span><span className="block text-sm font-semibold">Show the companion chat</span><span className="block text-xs text-foreground-subtle">Floating avatar + chat panel on every page.</span></span>
            <input type="checkbox" checked={form.chat_enabled !== '0'} onChange={(e) => set('chat_enabled', e.target.checked ? '1' : '0')} className="size-5 accent-[hsl(var(--primary))]" />
          </label>
          <div className="rounded-control border border-line bg-surface-sunken px-4 py-3 text-xs text-foreground-subtle">
            <span className="block text-sm font-semibold text-foreground">Avatar</span>
            The companion uses the Velvet logo girl. The extra character art has been removed.
          </div>
          <label className="block"><span className="text-xs font-bold text-foreground-muted">Name</span><input value={form.chat_name || ''} onChange={(e) => set('chat_name', e.target.value)} className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm outline-none focus:border-primary/70" /></label>
          <label className="block"><span className="text-xs font-bold text-foreground-muted">Greeting</span><input value={form.chat_greeting || ''} onChange={(e) => set('chat_greeting', e.target.value)} className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm outline-none focus:border-primary/70" /></label>
          <label className="block sm:col-span-2"><span className="text-xs font-bold text-foreground-muted">System prompt (personality)</span><textarea rows={3} value={form.chat_system_prompt || ''} onChange={(e) => set('chat_system_prompt', e.target.value)} className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm outline-none focus:border-primary/70" /></label>
        </div>
      </div>

      {/* ── Automation ─────────────────────────────────────────────────────── */}
      <div className="panel rounded-card p-5">
        <h3 className="inline-flex items-center gap-2 font-display text-lg font-extrabold"><Activity className="size-4 text-primary" aria-hidden /> Automation</h3>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="flex items-center justify-between gap-3 rounded-control border border-line bg-surface-sunken px-4 py-3">
            <span><span className="block text-sm font-semibold">Auto-scrape every day</span><span className="block text-xs text-foreground-subtle">In-process scheduler pulls new posts on a fixed interval.</span></span>
            <input type="checkbox" checked={form.auto_scrape_enabled !== '0'} onChange={(e) => set('auto_scrape_enabled', e.target.checked ? '1' : '0')} className="size-5 accent-[hsl(var(--primary))]" />
          </label>
          <label className="block"><span className="text-xs font-bold text-foreground-muted">Interval (hours)</span><input type="number" min={1} max={168} value={form.scrape_interval_hours || '24'} onChange={(e) => set('scrape_interval_hours', e.target.value)} className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm outline-none focus:border-primary/70" /></label>
          <label className="block"><span className="text-xs font-bold text-foreground-muted">Listing pages per house per run</span><input type="number" min={1} max={20} value={form.scrape_pages_per_site || '3'} onChange={(e) => set('scrape_pages_per_site', e.target.value)} className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm outline-none focus:border-primary/70" /></label>
          <label className="block"><span className="text-xs font-bold text-foreground-muted">Posts per cloud session</span><input type="number" min={20} max={200} value={form.scrape_batch_size || '120'} onChange={(e) => set('scrape_batch_size', e.target.value)} className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm outline-none focus:border-primary/70" /></label>
        </div>
      </div>

      {/* ── Page copy ─────────────────────────────────────────────────────── */}
      <div className="panel rounded-card p-5">
        <h3 className="inline-flex items-center gap-2 font-display text-lg font-extrabold"><MessagesSquare className="size-4 text-brass" aria-hidden /> Threads page copy</h3>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="text-xs font-bold text-foreground-muted">Heading</span><input value={form.threads_heading || ''} onChange={(e) => set('threads_heading', e.target.value)} placeholder="Threads" className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm outline-none focus:border-primary/70" /></label>
          <label className="block"><span className="text-xs font-bold text-foreground-muted">Subheading</span><input value={form.threads_subheading || ''} onChange={(e) => set('threads_subheading', e.target.value)} placeholder="Talk about what you are watching…" className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm outline-none focus:border-primary/70" /></label>
        </div>
      </div>

      {/* ── Velvet Kisses currency ───────────────────────────────────────── */}
      <div className="panel rounded-card p-5">
        <h3 className="inline-flex items-center gap-2 font-display text-lg font-extrabold"><KissIcon className="size-5" /> Velvet Kisses</h3>
        <p className="mt-1 text-sm text-foreground-muted">Kisses are the in-app currency. Lock a post from the <b>Posts</b> tab and set its price; members unlock it once with Kisses. New accounts get the welcome bonus below, and you can gift or remove Kisses per member in <b>Users</b>.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="text-xs font-bold text-foreground-muted">Welcome bonus for new accounts (Kisses)</span><input type="number" min={0} max={100000} value={form.welcome_kisses ?? '25'} onChange={(e) => set('welcome_kisses', e.target.value)} className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm outline-none focus:border-primary/70" /></label>
          <div className="flex items-end"><p className="rounded-control border border-line bg-surface-sunken px-3 py-2 text-xs text-foreground-subtle">Set to 0 to stop the bonus. Existing balances are never changed by this setting.</p></div>
        </div>
      </div>

      <div className="panel rounded-card p-5">
        <h3 className="inline-flex items-center gap-2 font-display text-lg font-extrabold"><Sparkles className="size-4 text-accent" aria-hidden /> Live page (Stripchat)</h3>
        <p className="mt-1 text-sm text-foreground-muted">The Live page streams public Stripchat rooms from the Stripcash Models API. The public feed already works with no key. For the full server-side feed and tracking, make a free Stripcash account (Stripchat’s official affiliate program), then set the token as <code className="rounded bg-surface-sunken px-1 py-0.5 font-mono text-[0.7rem]">STRIPCASH_API_TOKEN</code> in the app environment.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <a href="https://stripcash.com/sign-up" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-pill border border-primary/40 bg-primary/10 px-3 py-1.5 font-bold text-primary transition-colors hover:border-primary">Get a free Stripcash API key <ExternalLink className="size-3" aria-hidden /></a>
          <span className="text-foreground-subtle">Dashboard → Links &amp; Ad Creatives → API / scripts. Copy the bearer token.</span>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="text-xs font-bold text-foreground-muted">Heading</span><input value={form.live_heading || ''} onChange={(e) => set('live_heading', e.target.value)} className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm outline-none focus:border-primary/70" /></label>
          <label className="flex items-center justify-between gap-3 rounded-control border border-line bg-surface-sunken px-4 py-3"><span className="text-sm font-semibold">Show live rooms</span><input type="checkbox" checked={form.live_enabled !== '0'} onChange={(e) => set('live_enabled', e.target.checked ? '1' : '0')} className="size-5 accent-[hsl(var(--primary))]" /></label>
          <label className="block sm:col-span-2"><span className="text-xs font-bold text-foreground-muted">Affiliate link for “Open on Stripchat” (optional)</span><input value={form.live_affiliate_url || ''} onChange={(e) => set('live_affiliate_url', e.target.value)} placeholder="https://go.rmhfrtnd.com/?… your Stripcash tracking link" className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 font-mono text-xs outline-none focus:border-primary/70" /></label>
          <label className="block sm:col-span-2"><span className="text-xs font-bold text-foreground-muted">Fallback message (shown when the feed is empty or paused)</span><textarea rows={2} value={form.live_message || ''} onChange={(e) => set('live_message', e.target.value)} className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm outline-none focus:border-primary/70" /></label>
        </div>
      </div>

      <div className="flex justify-end"><button type="submit" disabled={busy} className="signal-gradient inline-flex items-center gap-2 rounded-control px-6 py-2.5 text-sm font-extrabold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5 disabled:opacity-60">{busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null} {busy ? 'Saving…' : 'Save settings'}</button></div>
    </form>
  );
}

/* --------------------------------- AI chat ---------------------------------- */

function AiTab({ data, onRefresh, toast }: { data: AdminData; onRefresh: () => Promise<void>; toast: (k: 'ok' | 'err', t: string) => void }) {
  const kinds = data.providerKinds;
  const [kind, setKind] = useState(kinds[0]?.kind || 'openai');
  const [label, setLabel] = useState('');
  const [baseUrl, setBaseUrl] = useState(kinds[0]?.defaultBase || '');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState(kinds[0]?.models[0] || '');
  const [priority, setPriority] = useState('10');
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState<number | null>(null);

  const kindMeta = kinds.find((k) => k.kind === kind);
  const changeKind = (k: string) => {
    setKind(k);
    const meta = kinds.find((x) => x.kind === k);
    setBaseUrl(meta?.defaultBase || '');
    setModel(meta?.models[0] || '');
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const r = await api('/api/admin/ai', { method: 'POST', body: JSON.stringify({ label, kind, base_url: baseUrl, api_key: apiKey, model, priority: Number(priority) || 100, enabled: true }) });
    setBusy(false);
    if (!r.ok) { toast('err', r.error || 'Could not add provider'); return; }
    toast('ok', 'Provider added — it joins the fallback chain by priority');
    setLabel(''); setApiKey('');
    await onRefresh();
  };
  const patch = async (id: number, body: Record<string, unknown>, msg: string) => {
    const r = await api('/api/admin/ai', { method: 'PATCH', body: JSON.stringify({ id, ...body }) });
    toast(r.ok ? 'ok' : 'err', r.ok ? msg : r.error || 'Failed');
    await onRefresh();
  };
  const remove = async (id: number) => {
    const r = await api(`/api/admin/ai?id=${id}`, { method: 'DELETE' });
    toast(r.ok ? 'ok' : 'err', r.ok ? 'Provider removed' : r.error || 'Failed');
    await onRefresh();
  };
  const test = async (id: number) => {
    setTesting(id);
    const r = await api<{ ok: boolean; message: string }>('/api/admin/ai', { method: 'PATCH', body: JSON.stringify({ id, action: 'test' }) });
    setTesting(null);
    if (!r.ok) { toast('err', r.error || 'Test failed'); return; }
    toast(r.data?.ok ? 'ok' : 'err', r.data?.message || (r.data?.ok ? 'Works' : 'Failed'));
    await onRefresh();
  };

  const ordered = [...data.providers].sort((a, b) => a.priority - b.priority || a.id - b.id);

  return (
    <div className="space-y-6">
      <SectionHead title="AI companion" sub="Providers are tried in priority order — if the first one fails, errors or is rate-limited, the next takes over automatically." />

      <div className="panel rounded-card p-5">
        <h3 className="font-display text-lg font-extrabold">Fallback chain</h3>
        {ordered.length === 0 ? (
          <p className="mt-2 text-sm text-foreground-muted">No providers yet. Add one below — the chat stays hidden/unavailable until a provider answers.</p>
        ) : (
          <ol className="mt-3 space-y-2">
            {ordered.map((p, i) => (
              <li key={p.id} className="flex items-center gap-3 rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-surface-raised font-display text-sm font-extrabold text-brass">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{p.label || p.kind} <span className="font-mono text-xs font-normal text-foreground-subtle">· {p.model}</span></span>
                  <span className="block text-[0.68rem] text-foreground-subtle">{p.kind} · priority {p.priority} {p.last_ok_at ? `· last ok ${formatRelativeTime(p.last_ok_at)}` : '· not used yet'}</span>
                </span>
                <span className={cn('rounded-pill px-2 py-0.5 text-[0.62rem] font-bold uppercase', !p.enabled ? 'bg-surface-raised text-foreground-subtle' : p.last_error ? 'bg-warning/15 text-warning' : 'bg-success/15 text-success')}>{!p.enabled ? 'off' : p.last_error ? 'error' : 'ready'}</span>
              </li>
            ))}
          </ol>
        )}
      </div>

      <form onSubmit={add} className="panel rounded-card p-5">
        <h3 className="font-display text-lg font-extrabold">Add provider</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block"><span className="text-xs font-bold text-foreground-muted">Kind</span>
            <select value={kind} onChange={(e) => changeKind(e.target.value)} className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm outline-none focus:border-primary/70">
              {kinds.map((k) => <option key={k.kind} value={k.kind}>{k.label}</option>)}
            </select>
          </label>
          <label className="block"><span className="text-xs font-bold text-foreground-muted">Label (optional)</span><input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. OpenAI · main" className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm outline-none focus:border-primary/70" /></label>
          <label className="block sm:col-span-2"><span className="text-xs font-bold text-foreground-muted">Base URL <span className="font-normal text-foreground-subtle">(OpenAI-compatible: works with OpenAI, OpenRouter, Groq, Together, a local server…)</span></span><input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder={kindMeta?.defaultBase || 'https://api.openai.com/v1'} className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 font-mono text-xs outline-none focus:border-primary/70" /></label>
          <label className="block"><span className="text-xs font-bold text-foreground-muted">API key</span><input value={apiKey} onChange={(e) => setApiKey(e.target.value)} type="password" autoComplete="off" placeholder="sk-…" className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 font-mono text-xs outline-none focus:border-primary/70" /></label>
          <label className="block"><span className="text-xs font-bold text-foreground-muted">Model</span><input value={model} onChange={(e) => setModel(e.target.value)} list="ai-models" placeholder="gpt-4o-mini" className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 font-mono text-xs outline-none focus:border-primary/70" />
            <datalist id="ai-models">{(kindMeta?.models || []).map((m) => <option key={m} value={m} />)}</datalist>
          </label>
          <label className="block"><span className="text-xs font-bold text-foreground-muted">Priority (lower = tried first)</span><input value={priority} onChange={(e) => setPriority(e.target.value)} type="number" className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm outline-none focus:border-primary/70" /></label>
          <div className="flex items-end sm:col-span-1"><button disabled={busy || !model.trim()} className="signal-gradient inline-flex w-full items-center justify-center gap-1.5 rounded-control px-5 py-2.5 text-sm font-extrabold text-primary-foreground shadow-glow disabled:opacity-60">{busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Plus className="size-4" aria-hidden />} Add provider</button></div>
        </div>
      </form>

      {data.providers.length > 0 ? (
        <div className="space-y-3">
          {ordered.map((p) => (
            <div key={p.id} className="panel rounded-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    {p.label || p.kind}
                    <span className="rounded-pill border border-line px-2 py-0.5 text-[0.62rem] font-bold text-foreground-subtle">{p.kind}</span>
                    <span className="rounded-pill border border-line px-2 py-0.5 text-[0.62rem] font-bold text-foreground-subtle">priority {p.priority}</span>
                    {!p.enabled ? <span className="rounded-pill bg-surface-raised px-2 py-0.5 text-[0.62rem] font-bold uppercase text-foreground-subtle">off</span> : null}
                  </p>
                  <p className="mt-0.5 font-mono text-xs text-foreground-subtle">{p.model} · {p.base_url || 'default base'} · key {p.api_key || '—'}</p>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  <button type="button" disabled={testing === p.id} onClick={() => void test(p.id)} className="inline-flex items-center gap-1.5 rounded-pill border border-line px-3 py-1 text-[0.66rem] font-bold text-foreground-muted hover:border-primary/60 hover:text-foreground disabled:opacity-60">{testing === p.id ? <Loader2 className="size-3 animate-spin" aria-hidden /> : <Play className="size-3" aria-hidden />} Test</button>
                  <button type="button" onClick={() => void patch(p.id, { enabled: !p.enabled }, p.enabled ? 'Provider disabled' : 'Provider enabled')} className="rounded-pill border border-line px-2.5 py-1 text-[0.66rem] font-bold text-foreground-muted hover:text-foreground">{p.enabled ? 'Disable' : 'Enable'}</button>
                  <button type="button" aria-label="Delete provider" onClick={() => void remove(p.id)} className="grid size-7 place-items-center rounded-full text-foreground-subtle hover:bg-danger/15 hover:text-danger"><Trash2 className="size-3.5" aria-hidden /></button>
                </div>
              </div>
              {p.last_error ? <p className="mt-2 rounded-control border border-warning/30 bg-warning/10 px-3 py-1.5 text-xs text-warning" title={p.last_error}>{p.last_error}</p> : null}
            </div>
          ))}
        </div>
      ) : null}
      <p className="text-xs text-foreground-subtle">Tip: add two or more providers with different priorities for resilience — when the first one is down or out of credits, the next answers the visitor transparently in the same chat message.</p>
    </div>
  );
}
