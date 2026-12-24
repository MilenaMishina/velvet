import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { chatWithFallback, type ChatMessage } from '@/lib/ai';
import { getSettings } from '@/lib/db';

export const dynamic = 'force-dynamic';

const MAX_TURNS = 16;
const MAX_CHARS = 1200;

/** POST /api/chat — { messages: [{ role, content }] } → { reply, provider, model } */
export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get('origin');
    if (origin && !origin.includes(request.headers.get('host') ?? '@@')) return NextResponse.json({ error: 'Cross-origin request refused.' }, { status: 403 });
    const settings = await getSettings();
    if (settings.chat_enabled === '0') return NextResponse.json({ error: 'The assistant is switched off.' }, { status: 403 });

    const body = (await request.json().catch(() => null)) as { messages?: unknown } | null;
    const raw = Array.isArray(body?.messages) ? (body!.messages as Array<{ role?: unknown; content?: unknown }>) : [];
    const messages: ChatMessage[] = raw
      .filter((m) => (m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string')
      .slice(-MAX_TURNS)
      .map((m) => ({ role: m.role as 'user' | 'assistant', content: String(m.content).slice(0, MAX_CHARS) }));
    if (!messages.length || messages[messages.length - 1]!.role !== 'user') {
      return NextResponse.json({ error: 'Send a message first.' }, { status: 400 });
    }

    const out = await chatWithFallback(messages);
    if (!out.ok) return NextResponse.json({ error: out.error || 'The assistant is unavailable right now.' }, { status: 502 });
    return NextResponse.json({ data: { reply: out.reply, provider: out.provider, model: out.model } }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[api/chat]', error);
    return NextResponse.json({ error: 'The assistant is unavailable right now.' }, { status: 500 });
  }
}
