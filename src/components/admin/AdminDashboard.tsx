'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Activity, Check, Clock, Database, Eye, ExternalLink, Film, Heart, Image as ImageIcon, KeyRound,
  LayoutDashboard, Loader2, LogOut, Pin, PinOff, Play, Plus, RefreshCw, Search, Settings as SettingsIcon,
  ShieldCheck, Sparkles, Trash2, TriangleAlert, UserCog, X, Zap,
} from 'lucide-react';

import { formatCompactNumber, formatDateTime, formatRelativeTime } from '@/lib/format';
import { cn } from '@/lib/utils';

/* ---------------------------------- types ---------------------------------- */

interface SiteRow {
  id: string; name: string; domain: string; baseUrl: string; tagline: string | null; description: string | null; logoUrl: string | null;
  accent: string; accent2: string; enabled: boolean; position: number; aspectRatio: number; postCount: number; videoCount: number; todayCount: number; lastScrapedAt: string | null;
}
interface KeyRow { id: number; label: string; maskedKey: string; provider: string; enabled: boolean; status: string; priority: number; lastUsedAt: string | null; lastError: string | null; createdAt: string }
interface Pool { total: number; ok: number; exhausted: number; invalid: number; disabled: number }
interface RunRow { id: number; siteId: string | null; trigger: string; startedAt: string; finishedAt: string | null; status: string; pages: number; added: number; updated: number; errors: number; notes: unknown }
interface UserRow { id: string; email: string; displayName: string; role: 'member' | 'admin'; createdAt: string; sessions: number; lastLoginAt: string | null }
interface GalleryRow { id: string; title: string | null; caption: string | null; imageUrl: string; position: number; status: string; createdAt: string }
interface PostRow { id: string; siteId: string; siteName: string; title: string; slug: string; kind: string; thumbnailUrl: string | null; views: number; likes: number; mediaCount: number; status: string; publishedAt: string | null; scrapedAt: string; pinnedAt: string | null }
interface AdminData {
  stats: { posts: number; videos: number; sites: number; users: number; views: number; likes: number; gallery: number; today: number; scraped24h: number };
  sites: SiteRow[]; users: UserRow[]; userError: string | null; runs: RunRow[]; keys: KeyRow[]; pool: Pool;
  settings: Record<string, string>; gallery: GalleryRow[]; posts: PostRow[]; engagement: { views24: number; likes24: number };
}

type Tab = 'overview' | 'scraper' | 'keys' | 'sites' | 'gallery' | 'posts' | 'users' | 'settings';

const TABS: Array<{ id: Tab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'scraper', label: 'Scraper', icon: Zap },
  { id: 'keys', label: 'API keys', icon: KeyRound },
  { id: 'sites', label: 'Sites', icon: Database },
  { id: 'gallery', label: 'Gallery', icon: ImageIcon },
  { id: 'posts', label: 'Posts', icon: Film },
  { id: 'users', label: 'Users', icon: UserCog },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
];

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
  const showToast = useCallback((kind: 'ok' | 'err', text: string) => { setToast({ kind, text }); setTimeout(() => setToast(null), 4200); }, []);

  const refreshAll = useCallback(async () => {
    const [keys, runs, sites, gallery, posts, users, settings] = await Promise.all([
      api<{ keys: KeyRow[]; summary: Pool }>('/api/admin/scraper/keys'),
      api<{ runs: Array<Record<string, unknown>>; running: boolean }>('/api/admin/scraper/run'),
      api<{ sites: Array<Record<string, unknown>> }>('/api/admin/sites'),
      api<{ items: GalleryRow[] }>('/api/admin/gallery'),
      api<{ posts: Array<Record<string, unknown>> }>('/api/admin/posts?limit=80'),
      api<{ users: UserRow[] }>('/api/admin/users'),
      api<{ settings: Record<string, string> }>('/api/admin/settings'),
    ]);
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
    }));
    router.refresh();
  }, [router]);

  const logout = async () => { await fetch('/api/admin/logout', { method: 'POST' }).catch(() => {}); router.refresh(); };

  return (
    <div className="mx-auto max-w-[1720px] px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-6 lg:flex-row">
        {/* Sidebar */}
        <aside className="lg:w-60 lg:shrink-0">
          <div className="panel rounded-card p-4 lg:sticky lg:top-24">
            <div className="flex items-center gap-2.5 px-1 pb-3">
              <span className="signal-gradient grid size-9 place-items-center rounded-control shadow-glow"><ShieldCheck className="size-[1.05rem] text-primary-foreground" aria-hidden /></span>
              <div><p className="font-display text-base font-extrabold leading-none">Velvet Admin</p><p className="mt-1 text-[0.65rem] font-semibold text-foreground-subtle">Operator console</p></div>
            </div>
            <nav className="no-scrollbar -mx-1 flex gap-1 overflow-x-auto lg:mx-0 lg:flex-col" aria-label="Admin sections">
              {TABS.map((t) => {
                const Icon = t.icon;
                return (
                  <button key={t.id} type="button" onClick={() => setTab(t.id)} className={cn('flex shrink-0 items-center gap-2.5 rounded-control px-3 py-2 text-[0.8rem] font-semibold transition-colors', tab === t.id ? 'bg-surface-raised text-foreground' : 'text-foreground-muted hover:bg-surface-raised/60 hover:text-foreground')}>
                    <Icon className={cn('size-4', tab === t.id ? 'text-primary' : '')} aria-hidden />
                    {t.label}
                  </button>
                );
              })}
            </nav>
            <div className="mt-4 hidden border-t border-line pt-3 lg:block">
              <Link href="/" className="flex items-center gap-2 rounded-control px-3 py-2 text-xs font-semibold text-foreground-muted hover:text-foreground"><ExternalLink className="size-3.5" aria-hidden /> View site</Link>
              <button type="button" onClick={() => void logout()} className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-xs font-semibold text-foreground-muted hover:text-danger"><LogOut className="size-3.5" aria-hidden /> Sign out</button>
            </div>
          </div>
        </aside>

        {/* Content */}
        <div className="min-w-0 flex-1">
          {tab === 'overview' ? <OverviewTab data={data} onRefresh={refreshAll} /> : null}
          {tab === 'scraper' ? <ScraperTab data={data} onRefresh={refreshAll} toast={showToast} /> : null}
          {tab === 'keys' ? <KeysTab data={data} onRefresh={refreshAll} toast={showToast} /> : null}
          {tab === 'sites' ? <SitesTab data={data} onRefresh={refreshAll} toast={showToast} /> : null}
          {tab === 'gallery' ? <GalleryTab data={data} onRefresh={refreshAll} toast={showToast} /> : null}
          {tab === 'posts' ? <PostsTab data={data} onRefresh={refreshAll} toast={showToast} /> : null}
          {tab === 'users' ? <UsersTab data={data} onRefresh={refreshAll} toast={showToast} /> : null}
          {tab === 'settings' ? <SettingsTab data={data} onRefresh={refreshAll} toast={showToast} /> : null}
        </div>
      </div>

      {toast ? (
        <div className={cn('fixed bottom-6 left-1/2 z-[70] -translate-x-1/2 rounded-pill px-5 py-2.5 text-sm font-bold shadow-lifted', toast.kind === 'ok' ? 'bg-success text-black' : 'bg-danger text-white')}>
          {toast.text}
        </div>
      ) : null}
    </div>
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

function OverviewTab({ data, onRefresh }: { data: AdminData; onRefresh: () => Promise<void> }) {
  const lastRun = data.runs[0];
  return (
    <div className="space-y-6">
      <SectionHead title="Overview" sub="Live health of the catalogue and the scraper.">
        <button type="button" onClick={() => void onRefresh()} className="inline-flex items-center gap-1.5 rounded-pill border border-line px-4 py-2 text-xs font-bold text-foreground-muted hover:text-foreground"><RefreshCw className="size-3.5" aria-hidden /> Refresh</button>
      </SectionHead>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Posts" value={formatCompactNumber(data.stats.posts)} hint={`${formatCompactNumber(data.stats.today)} in the last 24h`} icon={Film} />
        <Stat label="Videos" value={formatCompactNumber(data.stats.videos)} hint={`${formatCompactNumber(data.stats.gallery)} gallery photos`} icon={Play} />
        <Stat label="Views" value={formatCompactNumber(data.stats.views)} hint={`${formatCompactNumber(data.engagement.views24)} in the last 24h`} icon={Eye} />
        <Stat label="Likes" value={formatCompactNumber(data.stats.likes)} hint={`${formatCompactNumber(data.engagement.likes24)} in the last 24h`} icon={Heart} />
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

function KeysTab({ data, onRefresh, toast }: { data: AdminData; onRefresh: () => Promise<void>; toast: (k: 'ok' | 'err', t: string) => void }) {
  const [label, setLabel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [priority, setPriority] = useState('100');
  const [busy, setBusy] = useState(false);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKey.trim()) return;
    setBusy(true);
    const r = await api('/api/admin/scraper/keys', { method: 'POST', body: JSON.stringify({ label, apiKey, priority: Number(priority) || 100 }) });
    setBusy(false);
    if (!r.ok) { toast('err', r.error || 'Could not add key'); return; }
    toast('ok', 'Key added to the pool');
    setApiKey(''); setLabel('');
    await onRefresh();
  };
  const patch = async (id: number, body: Record<string, unknown>, msg: string) => {
    const r = await api(`/api/admin/scraper/keys/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
    toast(r.ok ? 'ok' : 'err', r.ok ? msg : r.error || 'Failed');
    await onRefresh();
  };
  const remove = async (id: number) => {
    const r = await api(`/api/admin/scraper/keys/${id}`, { method: 'DELETE' });
    toast(r.ok ? 'ok' : 'err', r.ok ? 'Key removed' : r.error || 'Failed');
    await onRefresh();
  };

  const statusStyle = (s: string, enabled: boolean) => !enabled ? 'bg-surface-raised text-foreground-subtle' : s === 'ok' ? 'bg-success/15 text-success' : s === 'exhausted' ? 'bg-warning/15 text-warning' : 'bg-danger/15 text-danger';

  return (
    <div className="space-y-6">
      <SectionHead title="API keys" sub="Browserless keys are used in priority order. When one runs out of units the scraper automatically moves to the next healthy key." />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Healthy" value={String(data.pool.ok)} icon={Check} />
        <Stat label="Out of units" value={String(data.pool.exhausted)} icon={TriangleAlert} />
        <Stat label="Invalid" value={String(data.pool.invalid)} icon={X} />
        <Stat label="Total" value={String(data.pool.total)} icon={KeyRound} />
      </div>

      <form onSubmit={add} className="panel rounded-card p-5">
        <h3 className="font-display text-lg font-extrabold">Add a key</h3>
        <p className="mt-1 text-sm text-foreground-muted">Paste another Browserless account key — it joins the pool and takes over automatically when earlier keys are exhausted.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-[1.2fr_1.6fr_0.5fr_auto]">
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Label (e.g. account 2)" className="rounded-control border border-line bg-surface-sunken px-3 py-2.5 text-sm outline-none focus:border-primary/70" />
          <input value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="Browserless API key" className="rounded-control border border-line bg-surface-sunken px-3 py-2.5 font-mono text-sm outline-none focus:border-primary/70" autoComplete="off" spellCheck={false} />
          <input value={priority} onChange={(e) => setPriority(e.target.value)} type="number" title="Priority (lower = used first)" className="rounded-control border border-line bg-surface-sunken px-3 py-2.5 text-sm outline-none focus:border-primary/70" />
          <button disabled={busy || !apiKey.trim()} className="signal-gradient inline-flex items-center justify-center gap-1.5 rounded-control px-5 py-2.5 text-sm font-extrabold text-primary-foreground shadow-glow disabled:opacity-60">{busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Plus className="size-4" aria-hidden />} Add key</button>
        </div>
      </form>

      <div className="panel overflow-hidden rounded-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead><tr className="border-b border-line text-[0.65rem] font-bold uppercase tracking-[0.08em] text-foreground-subtle"><th className="px-4 py-3">Key</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Priority</th><th className="px-4 py-3">Last used</th><th className="px-4 py-3">Note</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
            <tbody>
              {data.keys.length === 0 ? <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-foreground-subtle">No keys yet — add the first Browserless key above.</td></tr> : null}
              {data.keys.map((k) => (
                <tr key={k.id} className="border-b border-line/60 last:border-0">
                  <td className="px-4 py-3"><p className="font-semibold">{k.label}</p><p className="font-mono text-xs text-foreground-subtle">{k.maskedKey}</p></td>
                  <td className="px-4 py-3"><span className={cn('rounded-pill px-2 py-0.5 text-[0.62rem] font-bold uppercase', statusStyle(k.status, k.enabled))}>{!k.enabled ? 'disabled' : k.status}</span></td>
                  <td className="px-4 py-3 text-right tabular-nums">{k.priority}</td>
                  <td className="px-4 py-3 text-xs text-foreground-muted" suppressHydrationWarning>{k.lastUsedAt ? formatRelativeTime(k.lastUsedAt) : 'never'}</td>
                  <td className="max-w-[240px] truncate px-4 py-3 text-xs text-foreground-subtle" title={k.lastError || ''}>{k.lastError || '—'}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      {k.status !== 'ok' ? <button type="button" onClick={() => void patch(k.id, { reset: true, enabled: true }, 'Key reset to healthy')} className="rounded-pill border border-line px-2.5 py-1 text-[0.66rem] font-bold text-foreground-muted hover:text-foreground">Reset</button> : null}
                      <button type="button" onClick={() => void patch(k.id, { enabled: !k.enabled }, k.enabled ? 'Key disabled' : 'Key enabled')} className="rounded-pill border border-line px-2.5 py-1 text-[0.66rem] font-bold text-foreground-muted hover:text-foreground">{k.enabled ? 'Disable' : 'Enable'}</button>
                      <button type="button" onClick={() => void remove(k.id)} aria-label="Delete key" className="grid size-7 place-items-center rounded-full text-foreground-subtle hover:bg-danger/15 hover:text-danger"><Trash2 className="size-3.5" aria-hidden /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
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

/* --------------------------------- gallery --------------------------------- */

function GalleryTab({ data, onRefresh, toast }: { data: AdminData; onRefresh: () => Promise<void>; toast: (k: 'ok' | 'err', t: string) => void }) {
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const upload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) { toast('err', 'Choose an image first'); return; }
    setBusy(true);
    const fd = new FormData();
    fd.append('file', file); fd.append('title', title); fd.append('caption', caption);
    const r = await api('/api/admin/gallery', { method: 'POST', body: fd });
    setBusy(false);
    if (!r.ok) { toast('err', r.error || 'Upload failed'); return; }
    toast('ok', 'Photo added to the gallery');
    setTitle(''); setCaption(''); setFile(null); if (inputRef.current) inputRef.current.value = '';
    await onRefresh();
  };
  const patch = async (id: string, body: Record<string, unknown>, msg: string) => { const r = await api('/api/admin/gallery', { method: 'PATCH', body: JSON.stringify({ id, ...body }) }); toast(r.ok ? 'ok' : 'err', r.ok ? msg : r.error || 'Failed'); await onRefresh(); };
  const remove = async (id: string) => { const r = await api(`/api/admin/gallery?id=${encodeURIComponent(id)}`, { method: 'DELETE' }); toast(r.ok ? 'ok' : 'err', r.ok ? 'Photo deleted' : r.error || 'Failed'); await onRefresh(); };

  return (
    <div className="space-y-6">
      <SectionHead title="Gallery" sub="Photos uploaded here appear on the public Gallery page and its homepage teaser." />

      <form onSubmit={upload} className="panel rounded-card p-5">
        <h3 className="font-display text-lg font-extrabold">Upload a photo</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block"><span className="text-xs font-bold text-foreground-muted">Title (optional)</span><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Set name" className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm outline-none focus:border-primary/70" /></label>
          <label className="block"><span className="text-xs font-bold text-foreground-muted">Caption (optional)</span><input value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Short caption" className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm outline-none focus:border-primary/70" /></label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm text-foreground-muted file:mr-3 file:rounded-pill file:border-0 file:bg-surface-raised file:px-4 file:py-2 file:text-xs file:font-bold file:text-foreground" />
          <button disabled={busy || !file} className="signal-gradient inline-flex items-center gap-1.5 rounded-control px-5 py-2.5 text-sm font-extrabold text-primary-foreground shadow-glow disabled:opacity-60">{busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />} {busy ? 'Uploading…' : 'Upload'}</button>
          <span className="text-xs text-foreground-subtle">JPEG, PNG, WebP, GIF or AVIF · up to 8 MB</span>
        </div>
      </form>

      {data.gallery.length === 0 ? <p className="rounded-card border border-dashed border-line-strong p-8 text-center text-sm text-foreground-subtle">No gallery photos yet.</p> : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {data.gallery.map((g) => (
            <div key={g.id} className="panel overflow-hidden rounded-card">
              <div className="relative aspect-[4/5] bg-surface-sunken"><img src={g.imageUrl} alt={g.title || ''} className="size-full object-cover" loading="lazy" />
                {g.status !== 'published' ? <span className="absolute left-2 top-2 rounded-pill bg-black/75 px-2 py-0.5 text-[0.6rem] font-bold text-white">HIDDEN</span> : null}
              </div>
              <div className="space-y-2 p-3">
                <p className="line-clamp-1 text-sm font-semibold">{g.title || 'Untitled'}</p>
                <p className="line-clamp-1 text-xs text-foreground-subtle">{g.caption || '—'}</p>
                <div className="flex items-center gap-1.5">
                  <button type="button" onClick={() => void patch(g.id, { status: g.status === 'published' ? 'hidden' : 'published' }, g.status === 'published' ? 'Photo hidden' : 'Photo published')} className="rounded-pill border border-line px-2.5 py-1 text-[0.66rem] font-bold text-foreground-muted hover:text-foreground">{g.status === 'published' ? 'Hide' : 'Publish'}</button>
                  <button type="button" onClick={() => void remove(g.id)} aria-label="Delete photo" className="ml-auto grid size-7 place-items-center rounded-full text-foreground-subtle hover:bg-danger/15 hover:text-danger"><Trash2 className="size-3.5" aria-hidden /></button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------- posts ---------------------------------- */

function PostsTab({ data, onRefresh, toast }: { data: AdminData; onRefresh: () => Promise<void>; toast: (k: 'ok' | 'err', t: string) => void }) {
  const [q, setQ] = useState('');
  const [site, setSite] = useState('');
  const [rows, setRows] = useState<PostRow[]>(data.posts);
  const [busy, setBusy] = useState(false);

  const search = useCallback(async () => {
    setBusy(true);
    const params = new URLSearchParams(); if (q.trim()) params.set('q', q.trim()); if (site) params.set('site', site);
    const r = await api<{ posts: Array<Record<string, unknown>> }>(`/api/admin/posts?${params.toString()}`);
    setBusy(false);
    if (r.ok && r.data) setRows(r.data.posts.map((p) => ({ id: String(p.id), siteId: String(p.site_id), siteName: String(p.site_id), title: String(p.title), slug: String(p.slug), kind: String(p.kind), thumbnailUrl: p.thumbnail_url ? String(p.thumbnail_url) : null, views: Number(p.views ?? 0), likes: Number(p.likes ?? 0), mediaCount: Number(p.media_count ?? 0), status: String(p.status), publishedAt: p.published_at ? String(p.published_at) : null, scrapedAt: String(p.scraped_at), pinnedAt: p.pinned_at ? String(p.pinned_at) : null })));
  }, [q, site]);

  const patch = async (id: string, body: Record<string, unknown>, msg: string) => {
    const r = await api('/api/admin/posts', { method: 'PATCH', body: JSON.stringify({ id, ...body }) });
    toast(r.ok ? 'ok' : 'err', r.ok ? msg : r.error || 'Failed');
    if (r.ok) { setRows((prev) => prev.map((p) => p.id === id ? { ...p, status: typeof body.status === 'string' ? body.status : p.status, pinnedAt: typeof body.pinned === 'boolean' ? (body.pinned ? new Date().toISOString() : null) : p.pinnedAt } : p)); }
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <SectionHead title="Posts" sub="Moderate the catalogue: pin to the homepage, hide or restore." />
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
                <tr key={p.id} className="border-b border-line/60 last:border-0">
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
                  <td className="px-4 py-2.5"><span className={cn('rounded-pill px-2 py-0.5 text-[0.62rem] font-bold uppercase', p.status === 'published' ? 'bg-success/15 text-success' : 'bg-surface-raised text-foreground-subtle')}>{p.status}</span>{p.pinnedAt ? <span className="ml-1 rounded-pill bg-brass/15 px-2 py-0.5 text-[0.62rem] font-bold text-brass">PINNED</span> : null}</td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center justify-end gap-1.5">
                      <button type="button" title={p.pinnedAt ? 'Unpin' : 'Pin to homepage'} onClick={() => void patch(p.id, { pinned: !p.pinnedAt }, p.pinnedAt ? 'Unpinned' : 'Pinned to homepage')} className="grid size-7 place-items-center rounded-full text-foreground-subtle hover:bg-surface-raised hover:text-brass">{p.pinnedAt ? <PinOff className="size-3.5" aria-hidden /> : <Pin className="size-3.5" aria-hidden />}</button>
                      <button type="button" onClick={() => void patch(p.id, { status: p.status === 'published' ? 'hidden' : 'published' }, p.status === 'published' ? 'Post hidden' : 'Post restored')} className="rounded-pill border border-line px-2.5 py-1 text-[0.66rem] font-bold text-foreground-muted hover:text-foreground">{p.status === 'published' ? 'Hide' : 'Restore'}</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------- users ---------------------------------- */

function UsersTab({ data, onRefresh, toast }: { data: AdminData; onRefresh: () => Promise<void>; toast: (k: 'ok' | 'err', t: string) => void }) {
  const patch = async (id: string, role: 'admin' | 'member') => { const r = await api('/api/admin/users', { method: 'PATCH', body: JSON.stringify({ id, role }) }); toast(r.ok ? 'ok' : 'err', r.ok ? `Role set to ${role}` : r.error || 'Failed'); await onRefresh(); };
  const remove = async (id: string) => { const r = await api(`/api/admin/users?id=${encodeURIComponent(id)}`, { method: 'DELETE' }); toast(r.ok ? 'ok' : 'err', r.ok ? 'Account deleted' : r.error || 'Failed'); await onRefresh(); };
  return (
    <div className="space-y-6">
      <SectionHead title="Users" sub="Accounts live in Supabase Auth. Promote, demote or remove them here." />
      {data.userError ? <p className="rounded-card border border-danger/40 bg-danger/10 p-4 text-sm text-danger">Could not load accounts: {data.userError}</p> : null}
      <div className="panel overflow-hidden rounded-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead><tr className="border-b border-line text-[0.65rem] font-bold uppercase tracking-[0.08em] text-foreground-subtle"><th className="px-4 py-3">Account</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Joined</th><th className="px-4 py-3">Last sign-in</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
            <tbody>
              {data.users.length === 0 ? <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-foreground-subtle">No accounts yet.</td></tr> : null}
              {data.users.map((u) => (
                <tr key={u.id} className="border-b border-line/60 last:border-0">
                  <td className="px-4 py-3"><p className="font-semibold">{u.displayName}</p><p className="text-xs text-foreground-subtle">{u.email}</p></td>
                  <td className="px-4 py-3"><span className={cn('rounded-pill px-2 py-0.5 text-[0.62rem] font-bold uppercase', u.role === 'admin' ? 'bg-brass/15 text-brass' : 'bg-surface-raised text-foreground-muted')}>{u.role}</span></td>
                  <td className="px-4 py-3 text-xs text-foreground-muted">{formatDateTime(u.createdAt)}</td>
                  <td className="px-4 py-3 text-xs text-foreground-muted" suppressHydrationWarning>{u.lastLoginAt ? formatRelativeTime(u.lastLoginAt) : 'never'}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      <button type="button" onClick={() => void patch(u.id, u.role === 'admin' ? 'member' : 'admin')} className="rounded-pill border border-line px-2.5 py-1 text-[0.66rem] font-bold text-foreground-muted hover:text-foreground">{u.role === 'admin' ? 'Make member' : 'Make admin'}</button>
                      <button type="button" onClick={() => void remove(u.id)} aria-label="Delete account" className="grid size-7 place-items-center rounded-full text-foreground-subtle hover:bg-danger/15 hover:text-danger"><Trash2 className="size-3.5" aria-hidden /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* --------------------------------- settings -------------------------------- */

function SettingsTab({ data, onRefresh, toast }: { data: AdminData; onRefresh: () => Promise<void>; toast: (k: 'ok' | 'err', t: string) => void }) {
  const [form, setForm] = useState<Record<string, string>>(data.settings);
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const r = await api('/api/admin/settings', { method: 'PUT', body: JSON.stringify(form) });
    setBusy(false);
    toast(r.ok ? 'ok' : 'err', r.ok ? 'Settings saved' : r.error || 'Failed');
    await onRefresh();
  };
  return (
    <form onSubmit={save} className="space-y-6">
      <SectionHead title="Settings" sub="Automation, public copy and page content." />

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

      <div className="panel rounded-card p-5">
        <h3 className="inline-flex items-center gap-2 font-display text-lg font-extrabold"><ImageIcon className="size-4 text-brass" aria-hidden /> Gallery page copy</h3>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="text-xs font-bold text-foreground-muted">Heading</span><input value={form.gallery_heading || ''} onChange={(e) => set('gallery_heading', e.target.value)} className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm outline-none focus:border-primary/70" /></label>
          <label className="block"><span className="text-xs font-bold text-foreground-muted">Subheading</span><input value={form.gallery_subheading || ''} onChange={(e) => set('gallery_subheading', e.target.value)} className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm outline-none focus:border-primary/70" /></label>
        </div>
      </div>

      <div className="panel rounded-card p-5">
        <h3 className="inline-flex items-center gap-2 font-display text-lg font-extrabold"><Sparkles className="size-4 text-accent" aria-hidden /> Live page</h3>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="text-xs font-bold text-foreground-muted">Heading</span><input value={form.live_heading || ''} onChange={(e) => set('live_heading', e.target.value)} className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm outline-none focus:border-primary/70" /></label>
          <label className="flex items-center justify-between gap-3 rounded-control border border-line bg-surface-sunken px-4 py-3"><span className="text-sm font-semibold">Show “in progress”</span><input type="checkbox" checked={form.live_enabled !== '0'} onChange={(e) => set('live_enabled', e.target.checked ? '1' : '0')} className="size-5 accent-[hsl(var(--primary))]" /></label>
          <label className="block sm:col-span-2"><span className="text-xs font-bold text-foreground-muted">Message</span><textarea rows={2} value={form.live_message || ''} onChange={(e) => set('live_message', e.target.value)} className="mt-1 w-full rounded-control border border-line bg-surface-sunken px-3 py-2 text-sm outline-none focus:border-primary/70" /></label>
        </div>
      </div>

      <div className="flex justify-end"><button disabled={busy} className="signal-gradient inline-flex items-center gap-2 rounded-control px-6 py-2.5 text-sm font-extrabold text-primary-foreground shadow-glow disabled:opacity-60">{busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null} Save settings</button></div>
    </form>
  );
}
