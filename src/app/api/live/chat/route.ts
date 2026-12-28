import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { getCurrentUser, isSameOriginRequest } from '@/lib/auth';
import { ensureSchema, many, one, query } from '@/lib/db';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };
const ROOM_RE = /^[a-zA-Z0-9_-]{2,40}$/;

interface ChatRow {
  id: string;
  room: string;
  author: string;
  body: string;
  user_id: string | null;
  created_at: string;
}

function toMessage(r: ChatRow) {
  return {
    id: Number(r.id),
    room: r.room,
    author: r.author,
    body: r.body,
    fromViewer: false,
    mine: false,
    createdAt: new Date(r.created_at).toISOString(),
  };
}

/**
 * GET /api/live/chat?room=model&after=123 — live chat for one Velvet Live room.
 * Without `after` it returns the newest 40 messages (oldest first).
 */
export async function GET(request: NextRequest) {
  const room = (request.nextUrl.searchParams.get('room') || '').trim();
  if (!ROOM_RE.test(room)) return NextResponse.json({ error: 'Bad room.' }, { status: 400, headers: NO_STORE });
  const afterRaw = Number(request.nextUrl.searchParams.get('after') || 0);
  const after = Number.isFinite(afterRaw) && afterRaw > 0 ? Math.floor(afterRaw) : 0;
  try {
    await ensureSchema();
    const rows = after > 0
      ? await many<ChatRow>(
        `SELECT id::text AS id, room, author, body, user_id, created_at::text AS created_at
         FROM live_chat WHERE room = $1 AND id > $2 ORDER BY id ASC LIMIT 80`,
        [room, after],
      )
      : (await many<ChatRow>(
        `SELECT id::text AS id, room, author, body, user_id, created_at::text AS created_at
         FROM live_chat WHERE room = $1 ORDER BY id DESC LIMIT 40`,
        [room],
      )).reverse();
    return NextResponse.json({ data: { messages: rows.map(toMessage) } }, { headers: NO_STORE });
  } catch (error) {
    console.error('[api/live/chat GET]', error);
    return NextResponse.json({ error: 'Chat is not answering right now.' }, { status: 500, headers: NO_STORE });
  }
}

/** POST /api/live/chat { room, body, name? } — members chat as themselves, guests pick a name. */
export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: 'Cross-origin request refused.' }, { status: 403 });
  let payload: { room?: unknown; body?: unknown; name?: unknown };
  try { payload = (await request.json()) as typeof payload; } catch { return NextResponse.json({ error: 'Malformed request.' }, { status: 400 }); }
  const room = typeof payload.room === 'string' ? payload.room.trim() : '';
  const body = typeof payload.body === 'string' ? payload.body.replace(/\s+/g, ' ').trim() : '';
  if (!ROOM_RE.test(room)) return NextResponse.json({ error: 'Bad room.' }, { status: 400 });
  if (!body) return NextResponse.json({ error: 'Write a message first.' }, { status: 400 });
  if (body.length > 240) return NextResponse.json({ error: 'Keep messages under 240 characters.' }, { status: 400 });
  const user = await getCurrentUser().catch(() => null);
  if (user?.suspended) return NextResponse.json({ error: 'This account is suspended.' }, { status: 403 });
  const guestRaw = typeof payload.name === 'string' ? payload.name.replace(/[^\w -]/g, '').trim().slice(0, 20) : '';
  const author = user ? user.displayName.slice(0, 40) : (guestRaw || 'Guest');
  try {
    await ensureSchema();
    const before = await one<{ id: string }>(`SELECT COALESCE(MAX(id), 0)::text AS id FROM live_chat WHERE room = $1`, [room]);
    const row = await one<ChatRow>(
      `INSERT INTO live_chat (room, user_id, author, body) VALUES ($1, $2, $3, $4)
       RETURNING id::text AS id, room, author, body, user_id, created_at::text AS created_at`,
      [room, user?.id ?? null, author, body],
    );
    void before;
    void randomUUID;
    const msg = row ? toMessage(row) : null;
    return NextResponse.json({ data: { message: msg } }, { status: 201, headers: NO_STORE });
  } catch (error) {
    console.error('[api/live/chat POST]', error);
    return NextResponse.json({ error: 'Could not send the message. Try again.' }, { status: 500, headers: NO_STORE });
  }
}
