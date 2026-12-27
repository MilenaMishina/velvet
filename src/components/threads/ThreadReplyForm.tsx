'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Loader2, Send } from 'lucide-react';

/** Reply box on a thread detail page. Signed-in members only. */
export function ThreadReplyForm({ threadId, signedIn }: { threadId: string; signedIn: boolean }) {
  const router = useRouter();
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!signedIn) {
    return (
      <div className="thread-reply-lock">
        <p className="text-sm font-semibold">Want to join the conversation?</p>
        <Link href={`/login?next=${encodeURIComponent(`/threads/${threadId}`)}`} className="signal-gradient mt-3 inline-flex items-center gap-2 rounded-pill px-5 py-2.5 text-sm font-extrabold text-primary-foreground shadow-glow">
          Sign in to reply
        </Link>
      </div>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/threads/${threadId}/replies`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ body }),
      });
      const j = await res.json().catch(() => null);
      if (!res.ok) throw new Error(j?.error || 'Could not post the reply.');
      setBody('');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not post the reply.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="thread-reply-form">
      <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} maxLength={2000} required placeholder="Add your reply…" className="w-full resize-y rounded-control border border-line bg-surface-sunken/80 px-4 py-3 text-sm leading-relaxed outline-none transition-colors placeholder:text-foreground-subtle focus:border-primary/70 focus:ring-2 focus:ring-primary/20" />
      {error ? <p role="alert" className="mt-2 text-xs font-semibold text-danger">{error}</p> : null}
      <div className="mt-3 flex items-center justify-between gap-3">
        <span className="text-[0.68rem] text-foreground-subtle">{body.length}/2000</span>
        <button type="submit" disabled={busy || !body.trim()} className="signal-gradient inline-flex items-center gap-2 rounded-pill px-5 py-2.5 text-sm font-extrabold text-primary-foreground shadow-glow transition-transform hover:-translate-y-0.5 disabled:opacity-60">
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />} {busy ? 'Posting…' : 'Post reply'}
        </button>
      </div>
    </form>
  );
}
