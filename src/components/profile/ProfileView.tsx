'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  BadgeCheck, CalendarDays, Camera, Check, Crown, Eye, Flame, Gem, Heart, ImagePlus, KeyRound,
  Library, Link2, Loader2, MapPin, MessageCircle, MessagesSquare, Moon, PenLine, Pencil, Save, Share2, Sparkles, Swords,
  Trophy, X, Zap,
} from 'lucide-react';

import { KissIcon } from '@/components/KissIcon';
import { cn } from '@/lib/utils';
import type { EditableProfile, ProfileBadge, PublicProfile } from '@/lib/profile';

const TIER_COLOR: Record<string, string> = {
  rose: '#ff3d7f',
  gold: '#ffb020',
  violet: '#a78bfa',
  ice: '#38bdf8',
  amber: '#f59e0b',
};

function badgeIcon(name: string) {
  switch (name) {
    case 'crown': return Crown;
    case 'sparkles': return Sparkles;
    case 'message': return MessageCircle;
    case 'pen': return PenLine;
    case 'library': return Library;
    case 'chat': return MessageCircle;
    case 'chats': return MessagesSquare;
    case 'flame': return Flame;
    case 'eye': return Eye;
    case 'heart': return Heart;
    case 'gem': return Gem;
    case 'key': return KeyRound;
    case 'swords': return Swords;
    case 'trophy': return Trophy;
    case 'zap': return Zap;
    case 'moon': return Moon;
    default: return MessagesSquare;
  }
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((x) => x[0]?.toUpperCase() || '').join('') || 'V';
}

function joinDate(iso: string) {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function shortDate(iso: string) {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

function compact(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

const ACCENT_SWATCHES = ['#FF3D7F', '#FFB020', '#A855F7', '#38BDF8', '#34D399', '#FB7185', '#F472B6', '#F59E0B'];

function BadgeTile({ badge }: { badge: ProfileBadge }) {
  const Icon = badge.icon === 'kiss' ? KissIcon : badgeIcon(badge.icon);
  const color = TIER_COLOR[badge.tier] || '#ff3d7f';
  return (
    <div
      className={cn('badge-tile', badge.earned && 'badge-tile-earned')}
      style={{ ['--bt' as string]: color }}
      title={badge.earned ? badge.description : `${badge.description}${badge.progress ? ` (${Math.min(badge.progress.current, badge.progress.target)}/${badge.progress.target})` : ''}`}
    >
      <span className="badge-icon"><Icon className="size-4" aria-hidden /></span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[0.78rem] font-extrabold text-foreground">{badge.label}</span>
          {badge.earned ? <Check className="size-3 shrink-0 text-success" aria-hidden /> : null}
        </span>
        <span className="mt-0.5 block text-[0.66rem] leading-snug text-foreground-subtle">{badge.description}</span>
        {!badge.earned && badge.progress ? (
          <span className="mt-1.5 block">
            <span className="profile-progress block"><span style={{ width: `${Math.max(4, Math.min(100, (badge.progress.current / Math.max(1, badge.progress.target)) * 100))}%` }} /></span>
            <span className="mt-0.5 block text-[0.58rem] font-bold tabular-nums text-foreground-subtle">{Math.min(badge.progress.current, badge.progress.target)} / {badge.progress.target}</span>
          </span>
        ) : null}
      </span>
    </div>
  );
}

interface ProfileViewProps {
  profile: PublicProfile;
  own: EditableProfile | null;
}

export function ProfileView({ profile, own }: ProfileViewProps) {
  const router = useRouter();
  const accent = profile.accent || own?.accent || '#FF3D7F';
  const isOwn = Boolean(own) && own?.id === profile.id;
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<'threads' | 'replies'>('threads');
  const [copied, setCopied] = useState(false);
  const [showAllBadges, setShowAllBadges] = useState(false);

  // Editor state
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [username, setUsername] = useState(profile.username);
  const [bio, setBio] = useState(profile.bio || '');
  const [location, setLocation] = useState(profile.location || '');
  const [website, setWebsite] = useState(profile.website || '');
  const [accentColor, setAccentColor] = useState(profile.accent || '#FF3D7F');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile.avatarUrl);
  const [bannerUrl, setBannerUrl] = useState<string | null>(profile.bannerUrl);
  const [unameState, setUnameState] = useState<{ checking: boolean; ok: boolean; reason: string }>({ checking: false, ok: true, reason: '' });
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<'avatar' | 'banner' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const avatarInput = useRef<HTMLInputElement | null>(null);
  const bannerInput = useRef<HTMLInputElement | null>(null);
  const checkTimer = useRef(0);

  // Badges: earned first, then in-progress.
  const sortedBadges = [...profile.badges].sort((a, b) => Number(b.earned) - Number(a.earned));
  const badgeList = showAllBadges ? sortedBadges : sortedBadges.slice(0, 8);

  useEffect(() => {
    if (!saved) return;
    const t = window.setTimeout(() => setSaved(false), 2600);
    return () => window.clearTimeout(t);
  }, [saved]);

  const share = async () => {
    const url = `${window.location.origin}/@${profile.username}`;
    try {
      if (navigator.share) await navigator.share({ title: `${profile.displayName} on Velvet`, url });
      else await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch { /* dismissed */ }
  };

  const checkUsername = (value: string) => {
    const clean = value.replace(/^@+/, '').trim().toLowerCase();
    setUsername(clean);
    if (checkTimer.current) window.clearTimeout(checkTimer.current);
    if (!clean || clean === profile.username) { setUnameState({ checking: false, ok: true, reason: '' }); return; }
    setUnameState({ checking: true, ok: true, reason: '' });
    checkTimer.current = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/profile/username?u=${encodeURIComponent(clean)}`, { cache: 'no-store' });
        const j = await res.json().catch(() => null);
        const d = j?.data;
        if (d?.available && d?.username !== profile.username) setUnameState({ checking: false, ok: true, reason: 'Available' });
        else if (d?.available) setUnameState({ checking: false, ok: true, reason: '' });
        else setUnameState({ checking: false, ok: false, reason: d?.reason || 'Not available' });
      } catch {
        setUnameState({ checking: false, ok: true, reason: '' });
      }
    }, 380);
  };

  const upload = async (file: File, kind: 'avatar' | 'banner') => {
    setError(null);
    setUploading(kind);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('kind', kind);
      const res = await fetch('/api/profile/upload', { method: 'POST', body: fd });
      const j = await res.json().catch(() => null);
      if (!res.ok || !j?.data?.url) throw new Error(j?.error || 'Upload failed');
      if (kind === 'avatar') setAvatarUrl(j.data.url as string);
      else setBannerUrl(j.data.url as string);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setUploading(null);
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (username !== profile.username && !unameState.ok) { setError(unameState.reason || 'Pick another username.'); return; }
    setBusy(true);
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          displayName, username, bio, location, website,
          accent: accentColor, avatarUrl: avatarUrl || '', bannerUrl: bannerUrl || '',
        }),
      });
      const j = await res.json().catch(() => null);
      if (!res.ok) throw new Error(j?.error || 'Could not save the profile.');
      setSaved(true);
      setEditing(false);
      const nextUsername = j?.data?.profile?.username || username;
      if (nextUsername && nextUsername !== profile.username) router.replace(`/@${nextUsername}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the profile.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ ['--pa' as string]: accent }}>
      {/* ── Banner ─────────────────────────────────────────────────────────── */}
      <div className="profile-banner">
        {bannerUrl ? <img src={bannerUrl} alt="" /> : null}
        <div aria-hidden className="absolute inset-0 bg-[radial-gradient(80%_120%_at_15%_0%,rgba(255,255,255,0.12),transparent_55%)]" />
        <div className="absolute bottom-3 right-3 z-[2] flex items-center gap-2">
          <button type="button" onClick={() => void share()} className="inline-flex items-center gap-1.5 rounded-pill border border-white/20 bg-black/45 px-3.5 py-2 text-xs font-bold text-white backdrop-blur-md transition-colors hover:bg-black/70">
            {copied ? <Check className="size-3.5" aria-hidden /> : <Share2 className="size-3.5" aria-hidden />}
            {copied ? 'Link copied' : 'Share'}
          </button>
          {isOwn ? (
            <button type="button" onClick={() => setEditing((v) => !v)} className="signal-gradient inline-flex items-center gap-1.5 rounded-pill px-3.5 py-2 text-xs font-extrabold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5">
              {editing ? <X className="size-3.5" aria-hidden /> : <Pencil className="size-3.5" aria-hidden />}
              {editing ? 'Close editor' : 'Edit profile'}
            </button>
          ) : null}
        </div>
      </div>

      {/* ── Identity card ──────────────────────────────────────────────────── */}
      <div className="relative z-[3] -mt-14 px-3 sm:-mt-16 sm:px-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <div className="profile-avatar">
            <span className="profile-avatar-inner">
              {avatarUrl ? <img src={avatarUrl} alt={`${profile.displayName}'s avatar`} /> : initials(profile.displayName)}
            </span>
          </div>
          <div className="min-w-0 flex-1 pb-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate font-display text-2xl font-extrabold tracking-[-0.035em] sm:text-4xl">{profile.displayName}</h1>
              {profile.role === 'admin' ? (
                <span className="inline-flex items-center gap-1 rounded-pill border border-primary/40 bg-primary/10 px-2.5 py-1 text-[0.6rem] font-extrabold uppercase tracking-[0.1em] text-primary"><BadgeCheck className="size-3" aria-hidden /> Staff</span>
              ) : null}
            </div>
            <p className="mt-0.5 text-sm font-bold text-foreground-subtle">@{profile.username}</p>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-foreground-muted">
              <span className="inline-flex items-center gap-1"><CalendarDays className="size-3.5" aria-hidden /> Joined {joinDate(profile.createdAt)}</span>
              {profile.location ? <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" aria-hidden /> {profile.location}</span> : null}
              {profile.website ? (
                <a href={profile.website} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-primary hover:underline"><Link2 className="size-3.5" aria-hidden /> {profile.website.replace(/^https?:\/\//i, '').replace(/\/$/, '')}</a>
              ) : null}
              <span className="inline-flex items-center gap-1 text-brass"><KissIcon className="size-3.5" /> {compact(profile.kisses)} Kisses</span>
            </div>
          </div>

          {/* Level */}
          <div className="w-full rounded-2xl border border-line bg-surface/70 p-3.5 backdrop-blur-xl sm:w-64">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[0.62rem] font-extrabold uppercase tracking-[0.14em] text-foreground-subtle">
                <Sparkles className="size-3.5" style={{ color: accent }} aria-hidden /> Level {profile.level.level}
              </span>
              <span className="font-display text-sm font-extrabold" style={{ color: accent }}>{profile.level.label}</span>
            </div>
            <div className="profile-progress mt-2"><span style={{ width: `${Math.max(4, Math.round(profile.level.progress * 100))}%` }} /></div>
            <p className="mt-1.5 text-[0.64rem] font-semibold tabular-nums text-foreground-subtle">
              {profile.level.xp} XP{profile.level.level < 10 ? ` · ${Math.max(0, profile.level.next - profile.level.xp)} to next level` : ' · top rank'}
            </p>
          </div>
        </div>

        {profile.bio ? (
          <p className="mt-4 max-w-3xl whitespace-pre-line text-[0.92rem] leading-relaxed text-foreground-muted">{profile.bio}</p>
        ) : isOwn ? (
          <p className="mt-4 text-sm text-foreground-subtle">No bio yet — open the editor to write one.</p>
        ) : null}

        {/* Stats */}
        <div className="mt-5 grid grid-cols-3 gap-2 sm:grid-cols-6">
          <div className="profile-stat"><p className="profile-stat-num">{compact(profile.stats.threads)}</p><p className="profile-stat-label">Threads</p></div>
          <div className="profile-stat"><p className="profile-stat-num">{compact(profile.stats.replies)}</p><p className="profile-stat-label">Replies</p></div>
          <div className="profile-stat"><p className="profile-stat-num">{compact(profile.stats.likesGiven)}</p><p className="profile-stat-label">Likes</p></div>
          <div className="profile-stat"><p className="profile-stat-num">{compact(profile.stats.arenaWins)}</p><p className="profile-stat-label">Duel wins</p></div>
          <div className="profile-stat"><p className="profile-stat-num">{profile.earnedCount}<span className="text-foreground-subtle">/{profile.badges.length}</span></p><p className="profile-stat-label">Badges</p></div>
          <div className="profile-stat"><p className="profile-stat-num">{compact(profile.stats.views)}</p><p className="profile-stat-label">Profile views</p></div>
        </div>
      </div>

      {/* ── Editor ─────────────────────────────────────────────────────────── */}
      {isOwn && editing ? (
        <form onSubmit={save} className="mt-6 overflow-hidden rounded-[1.4rem] border border-primary/30 bg-surface/85 shadow-lifted backdrop-blur-xl">
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
            <div>
              <p className="font-display text-lg font-extrabold tracking-[-0.02em]">Edit your public profile</p>
              <p className="text-xs text-foreground-subtle">This is what everyone sees at <span className="font-bold text-foreground-muted">/@{profile.username}</span></p>
            </div>
            <button type="button" onClick={() => setEditing(false)} aria-label="Close editor" className="grid size-8 place-items-center rounded-full text-foreground-subtle hover:bg-surface-raised hover:text-foreground"><X className="size-4" aria-hidden /></button>
          </div>

          <div className="grid gap-5 p-4 sm:p-5 lg:grid-cols-[1fr_1fr]">
            {/* Photos */}
            <div className="space-y-4">
              <div>
                <span className="field-label">Banner</span>
                <div className="relative h-28 overflow-hidden rounded-xl border border-line bg-surface-sunken sm:h-36">
                  {bannerUrl ? <img src={bannerUrl} alt="" className="size-full object-cover" /> : <span className="grid size-full place-items-center text-xs font-semibold text-foreground-subtle">No banner yet</span>}
                  <input ref={bannerInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f, 'banner'); e.target.value = ''; }} />
                  <div className="absolute right-2 top-2 flex gap-1.5">
                    <button type="button" onClick={() => bannerInput.current?.click()} disabled={uploading !== null} className="inline-flex items-center gap-1 rounded-pill bg-black/65 px-3 py-1.5 text-[0.66rem] font-bold text-white backdrop-blur transition-colors hover:bg-black/85 disabled:opacity-60">
                      {uploading === 'banner' ? <Loader2 className="size-3 animate-spin" aria-hidden /> : <ImagePlus className="size-3" aria-hidden />} {uploading === 'banner' ? 'Uploading…' : 'Change'}
                    </button>
                    {bannerUrl ? <button type="button" onClick={() => setBannerUrl(null)} aria-label="Remove banner" className="grid size-7 place-items-center rounded-full bg-black/65 text-white backdrop-blur hover:bg-black/85"><X className="size-3.5" aria-hidden /></button> : null}
                  </div>
                </div>
              </div>
              <div>
                <span className="field-label">Profile photo</span>
                <div className="flex items-center gap-4">
                  <span className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-2xl border border-line bg-gradient-to-br from-primary/40 to-accent/30 font-display text-2xl font-extrabold text-white">
                    {avatarUrl ? <img src={avatarUrl} alt="" className="size-full object-cover" /> : initials(displayName || profile.displayName)}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <input ref={avatarInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f, 'avatar'); e.target.value = ''; }} />
                    <button type="button" onClick={() => avatarInput.current?.click()} disabled={uploading !== null} className="inline-flex items-center gap-1.5 rounded-pill border border-line px-3.5 py-2 text-xs font-bold text-foreground-muted transition-colors hover:border-primary/60 hover:text-foreground disabled:opacity-60">
                      {uploading === 'avatar' ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Camera className="size-3.5" aria-hidden />} {uploading === 'avatar' ? 'Uploading…' : 'Upload photo'}
                    </button>
                    {avatarUrl ? <button type="button" onClick={() => setAvatarUrl(null)} className="rounded-pill border border-line px-3.5 py-2 text-xs font-bold text-foreground-subtle transition-colors hover:border-danger/50 hover:text-danger">Remove</button> : null}
                  </div>
                </div>
                <p className="mt-2 text-[0.66rem] text-foreground-subtle">Square images look best. Up to 6 MB. Banner up to 10 MB.</p>
              </div>

              <div>
                <span className="field-label">Accent colour</span>
                <div className="flex flex-wrap items-center gap-2">
                  {ACCENT_SWATCHES.map((c) => (
                    <button key={c} type="button" onClick={() => setAccentColor(c)} aria-label={`Accent ${c}`} aria-pressed={accentColor.toUpperCase() === c} className={cn('size-7 rounded-full border-2 transition-transform hover:scale-110', accentColor.toUpperCase() === c ? 'border-white scale-110' : 'border-white/15')} style={{ background: c }} />
                  ))}
                  <label className="relative inline-flex size-7 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-dashed border-line-strong text-foreground-subtle hover:border-primary/60" title="Custom colour">
                    <input type="color" value={accentColor} onChange={(e) => setAccentColor(e.target.value.toUpperCase())} className="absolute inset-0 size-full cursor-pointer opacity-0" aria-label="Custom accent colour" />
                    <Sparkles className="size-3.5" aria-hidden />
                  </label>
                  <span className="ml-1 text-[0.68rem] font-bold tabular-nums text-foreground-subtle">{accentColor}</span>
                </div>
              </div>
            </div>

            {/* Fields */}
            <div className="space-y-3.5">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="field-label">Display name</span>
                  <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required minLength={2} maxLength={40} className="field-input" />
                </label>
                <label className="block">
                  <span className="field-label">Username</span>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-foreground-subtle">@</span>
                    <input value={username} onChange={(e) => checkUsername(e.target.value)} required minLength={3} maxLength={20} pattern="[a-zA-Z0-9_]+" className="field-input !pl-7" />
                  </div>
                  <span className={cn('mt-1 block text-[0.64rem] font-bold', unameState.checking ? 'text-foreground-subtle' : unameState.ok ? 'text-success' : 'text-danger')}>
                    {unameState.checking ? 'Checking availability…' : unameState.reason || '3–20 letters, numbers or underscores'}
                  </span>
                </label>
              </div>
              <label className="block">
                <span className="field-label">Bio <span className="font-semibold normal-case tracking-normal text-foreground-subtle">· {bio.length}/320</span></span>
                <textarea value={bio} onChange={(e) => setBio(e.target.value.slice(0, 320))} rows={3} placeholder="Tell people who you are and what you love to watch…" className="field-input resize-y" />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="field-label">Location</span>
                  <input value={location} onChange={(e) => setLocation(e.target.value.slice(0, 60))} placeholder="Mumbai, IN" className="field-input" />
                </label>
                <label className="block">
                  <span className="field-label">Website</span>
                  <input value={website} onChange={(e) => setWebsite(e.target.value.slice(0, 120))} placeholder="yoursite.com" className="field-input" />
                </label>
              </div>
              {error ? <p role="alert" className="rounded-control border border-danger/40 bg-danger/10 px-3 py-2 text-xs font-semibold text-danger">{error}</p> : null}
              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button type="button" onClick={() => setEditing(false)} className="rounded-pill border border-line px-5 py-2.5 text-sm font-bold text-foreground-muted transition-colors hover:border-line-strong hover:text-foreground">Cancel</button>
                <button type="submit" disabled={busy || uploading !== null} className="signal-gradient inline-flex items-center gap-2 rounded-pill px-6 py-2.5 text-sm font-extrabold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5 disabled:opacity-60">
                  {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Save className="size-4" aria-hidden />} {busy ? 'Saving…' : 'Save profile'}
                </button>
              </div>
            </div>
          </div>
        </form>
      ) : null}

      {saved ? (
        <div role="status" className="fixed bottom-20 left-1/2 z-[100] -translate-x-1/2 rounded-pill border border-success/40 bg-black/85 px-4 py-2 text-xs font-bold text-white shadow-lifted backdrop-blur-md md:bottom-6">
          Profile saved · looking sharp
        </div>
      ) : null}

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
        {/* ── Activity ─────────────────────────────────────────────────────── */}
        <section className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Profile activity">
            <button type="button" role="tab" aria-selected={tab === 'threads'} onClick={() => setTab('threads')} className={cn('chip', tab === 'threads' && 'chip-active')}>
              Threads <span className="ml-1 opacity-60">{profile.threads.length}</span>
            </button>
            <button type="button" role="tab" aria-selected={tab === 'replies'} onClick={() => setTab('replies')} className={cn('chip', tab === 'replies' && 'chip-active')}>
              Replies <span className="ml-1 opacity-60">{profile.replies.length}</span>
            </button>
          </div>

          {tab === 'threads' ? (
            profile.threads.length > 0 ? (
              <ul className="forum-shell">
                {profile.threads.map((t) => (
                  <li key={t.id} className="forum-row !grid-cols-[minmax(0,1fr)_auto]" style={{ ['--ca' as string]: accent }}>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="forum-prefix" style={{ ['--ca' as string]: accent }}>{t.prefix || t.category}</span>
                        <Link href={`/threads/${t.id}`} className="min-w-0"><span className="forum-title line-clamp-1 text-[0.92rem]">{t.title}</span></Link>
                      </div>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-[0.66rem] font-semibold text-foreground-subtle">
                        <span suppressHydrationWarning>{shortDate(t.createdAt)}</span>
                        <span className="inline-flex items-center gap-1"><MessageCircle className="size-3" aria-hidden /> {t.replyCount}</span>
                        <span className="inline-flex items-center gap-1"><Eye className="size-3" aria-hidden /> {compact(t.views)}</span>
                      </p>
                    </div>
                    {t.imageUrl ? (
                      <Link href={`/threads/${t.id}`} className="block h-12 w-10 shrink-0 overflow-hidden rounded-lg bg-surface-sunken">
                        <img src={t.imageUrl} alt="" loading="lazy" className="size-full object-cover" />
                      </Link>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <div className="rounded-2xl border border-dashed border-line-strong bg-surface/40 px-6 py-10 text-center">
                <p className="font-display text-lg font-extrabold">{isOwn ? 'You have not started a thread yet' : `${profile.displayName} has not started a thread yet`}</p>
                <p className="mt-1 text-sm text-foreground-muted">Finds, reviews and questions live in the Velvet forum.</p>
                {isOwn ? <Link href="/threads" className="signal-gradient mt-4 inline-flex rounded-pill px-5 py-2 text-xs font-extrabold text-primary-foreground shadow-glow">Start a thread</Link> : null}
              </div>
            )
          ) : profile.replies.length > 0 ? (
            <ul className="space-y-2.5">
              {profile.replies.map((r) => (
                <li key={r.id} className="rounded-xl border border-line bg-surface/60 p-3.5">
                  <Link href={`/threads/${r.threadId}`} className="inline-flex items-center gap-1.5 text-xs font-bold transition-colors hover:text-primary" style={{ color: accent }}>
                    <MessagesSquare className="size-3.5" aria-hidden /> {r.threadTitle}
                  </Link>
                  <p className="mt-1.5 line-clamp-3 whitespace-pre-line text-sm leading-relaxed text-foreground-muted">{r.body}</p>
                  <p className="mt-1.5 text-[0.64rem] font-semibold text-foreground-subtle">{shortDate(r.createdAt)}</p>
                </li>
              ))}
            </ul>
          ) : (
            <div className="rounded-2xl border border-dashed border-line-strong bg-surface/40 px-6 py-10 text-center">
              <p className="font-display text-lg font-extrabold">No replies yet</p>
              <p className="mt-1 text-sm text-foreground-muted">Replies show up here with a link to the thread.</p>
            </div>
          )}
        </section>

        {/* ── Badges / milestones ──────────────────────────────────────────── */}
        <aside className="min-w-0 space-y-4">
          <div className="rounded-2xl border border-line bg-surface/70 p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="inline-flex items-center gap-2 font-display text-lg font-extrabold tracking-[-0.02em]">
                <Trophy className="size-4 text-brass" aria-hidden /> Badges &amp; milestones
              </h2>
              <span className="rounded-pill border border-line px-2.5 py-1 text-[0.6rem] font-extrabold tabular-nums text-foreground-subtle">{profile.earnedCount} / {profile.badges.length}</span>
            </div>
            <div className="profile-progress mt-2.5"><span style={{ width: `${Math.max(4, (profile.earnedCount / Math.max(1, profile.badges.length)) * 100)}%` }} /></div>
            <div className="mt-3 grid gap-2">
              {badgeList.map((b) => <BadgeTile key={b.id} badge={b} />)}
            </div>
            {sortedBadges.length > 8 ? (
              <button type="button" onClick={() => setShowAllBadges((v) => !v)} className="mt-3 w-full rounded-pill border border-line py-2 text-xs font-bold text-foreground-muted transition-colors hover:border-primary/60 hover:text-foreground">
                {showAllBadges ? 'Show fewer badges' : `Show all ${sortedBadges.length} badges`}
              </button>
            ) : null}
          </div>

          <div className="rounded-2xl border border-line bg-surface/70 p-4">
            <h2 className="font-display text-base font-extrabold tracking-[-0.02em]">Arena record</h2>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border border-line/80 bg-surface-raised/40 px-2 py-2.5"><p className="font-display text-xl font-extrabold tabular-nums">{profile.stats.arenaWins}</p><p className="text-[0.58rem] font-bold uppercase tracking-[0.1em] text-foreground-subtle">Wins</p></div>
              <div className="rounded-xl border border-line/80 bg-surface-raised/40 px-2 py-2.5"><p className="font-display text-xl font-extrabold tabular-nums">{profile.stats.arenaLosses}</p><p className="text-[0.58rem] font-bold uppercase tracking-[0.1em] text-foreground-subtle">Losses</p></div>
              <div className="rounded-xl border border-line/80 bg-surface-raised/40 px-2 py-2.5"><p className="font-display text-xl font-extrabold tabular-nums">{profile.stats.arenaBest}</p><p className="text-[0.58rem] font-bold uppercase tracking-[0.1em] text-foreground-subtle">Best</p></div>
            </div>
            <p className="mt-2.5 text-[0.68rem] font-semibold text-foreground-subtle">
              {profile.stats.arenaMatches} {profile.stats.arenaMatches === 1 ? 'duel' : 'duels'} finished{profile.stats.arenaStreak > 1 ? ` · ${profile.stats.arenaStreak}-win streak` : ''}.
            </p>
            <Link href="/arena/jiggle-duel" className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-pill border border-primary/40 bg-primary/10 py-2 text-xs font-extrabold text-primary transition-colors hover:bg-primary/20">
              <Swords className="size-3.5" aria-hidden /> Challenge on Jiggle Duel
            </Link>
          </div>

          <div className="rounded-2xl border border-line bg-surface/70 p-4 text-[0.7rem] font-semibold leading-relaxed text-foreground-subtle">
            Member #{profile.stats.memberNumber} · joined {joinDate(profile.createdAt)}. Profile link: <span className="font-bold text-foreground-muted">velvet / @{profile.username}</span>
          </div>
        </aside>
      </div>
    </div>
  );
}
