import { many, query, getSettings } from '@/lib/db';

/**
 * AI companion providers.
 *
 * Providers live in `ai_providers` and are tried in priority order (lowest number
 * first). When one fails (bad key, rate limit, timeout, 5xx) its error is recorded
 * and the next healthy provider answers — the chat never breaks because of one
 * provider. Kinds:
 *   • openai    — any OpenAI-compatible /chat/completions endpoint (OpenAI, OpenRouter, Groq, Together, local…)
 *   • anthropic — Anthropic /v1/messages
 *   • gemini    — Google Generative Language generateContent
 */

export type ProviderKind = 'openai' | 'anthropic' | 'gemini';

export interface AiProvider {
  id: number;
  label: string;
  kind: ProviderKind;
  base_url: string;
  api_key: string;
  model: string;
  priority: number;
  enabled: boolean;
  last_ok_at: string | null;
  last_error: string | null;
}

export interface ChatMessage { role: 'user' | 'assistant'; content: string }

export const PROVIDER_KINDS: Array<{ kind: ProviderKind; label: string; defaultBase: string; models: string[] }> = [
  { kind: 'openai', label: 'OpenAI-compatible', defaultBase: 'https://api.openai.com/v1', models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini'] },
  { kind: 'anthropic', label: 'Anthropic', defaultBase: 'https://api.anthropic.com', models: ['claude-haiku-4-5', 'claude-sonnet-4-5', 'claude-opus-4-1'] },
  { kind: 'gemini', label: 'Google Gemini', defaultBase: 'https://generativelanguage.googleapis.com/v1beta', models: ['gemini-2.0-flash', 'gemini-2.5-flash'] },
];

export async function listProviders(): Promise<AiProvider[]> {
  const rows = await many<Record<string, unknown>>(
    `SELECT id, label, kind, base_url, api_key, model, priority, enabled, last_ok_at::text, last_error FROM ai_providers ORDER BY priority ASC, id ASC`,
  );
  return rows.map((r) => ({
    id: Number(r.id), label: String(r.label ?? ''), kind: String(r.kind ?? 'openai') as ProviderKind,
    base_url: String(r.base_url ?? ''), api_key: String(r.api_key ?? ''), model: String(r.model ?? ''),
    priority: Number(r.priority ?? 100), enabled: Boolean(r.enabled),
    last_ok_at: r.last_ok_at == null ? null : String(r.last_ok_at), last_error: r.last_error == null ? null : String(r.last_error),
  }));
}

function normalizeBase(kind: ProviderKind, base: string): string {
  const b = (base || '').trim().replace(/\/+$/, '');
  if (kind === 'openai') {
    if (!b) return 'https://api.openai.com/v1';
    if (/\/v1$/.test(b) || /\/v1\/?$/.test(b)) return b;
    // Allow just the host (e.g. https://openrouter.ai/api) without forcing /v1 when a path exists.
    return /^https?:\/\/[^/]+$/.test(b) ? `${b}/v1` : b;
  }
  if (kind === 'anthropic') return b || 'https://api.anthropic.com';
  // gemini
  if (!b) return 'https://generativelanguage.googleapis.com/v1beta';
  return b;
}

async function callOpenAI(p: AiProvider, system: string, messages: ChatMessage[], signal: AbortSignal): Promise<string> {
  const base = normalizeBase('openai', p.base_url);
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p.api_key}` },
    body: JSON.stringify({ model: p.model, messages: [{ role: 'system', content: system }, ...messages], temperature: 0.9, max_tokens: 260 }),
    signal,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 180)}`);
  const j = JSON.parse(text) as { choices?: Array<{ message?: { content?: string } }> };
  const out = j.choices?.[0]?.message?.content?.trim();
  if (!out) throw new Error('Empty response');
  return out;
}

async function callAnthropic(p: AiProvider, system: string, messages: ChatMessage[], signal: AbortSignal): Promise<string> {
  const base = normalizeBase('anthropic', p.base_url);
  const res = await fetch(`${base}/v1/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': p.api_key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: p.model, system, messages, max_tokens: 260, temperature: 0.9 }),
    signal,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 180)}`);
  const j = JSON.parse(text) as { content?: Array<{ type?: string; text?: string }> };
  const out = (j.content || []).filter((c) => c.type === 'text').map((c) => c.text || '').join('').trim();
  if (!out) throw new Error('Empty response');
  return out;
}

async function callGemini(p: AiProvider, system: string, messages: ChatMessage[], signal: AbortSignal): Promise<string> {
  const base = normalizeBase('gemini', p.base_url);
  const model = p.model || 'gemini-2.0-flash';
  const res = await fetch(`${base}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(p.api_key)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
      generationConfig: { temperature: 0.9, maxOutputTokens: 260 },
    }),
    signal,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 180)}`);
  const j = JSON.parse(text) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  const out = (j.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join('').trim();
  if (!out) throw new Error('Empty response');
  return out;
}

export interface ChatOutcome { ok: boolean; reply?: string; provider?: string; model?: string; error?: string }

/** Ask the companion: tries enabled providers in priority order until one answers. */
export async function chatWithFallback(messages: ChatMessage[], timeoutMs = 25_000): Promise<ChatOutcome> {
  const settings = await getSettings();
  const system = settings.chat_system_prompt || 'You are Belle, the playful host of Velvet, an adult video index. Keep replies short and flirty but not explicit.';
  const providers = (await listProviders()).filter((p) => p.enabled);
  if (!providers.length) return { ok: false, error: 'No AI provider is configured yet. Add one in Admin → AI chat.' };
  let lastError = 'No provider answered';

  for (const p of providers) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const t0 = Date.now();
    try {
      let reply: string;
      if (p.kind === 'anthropic') reply = await callAnthropic(p, system, messages, ctrl.signal);
      else if (p.kind === 'gemini') reply = await callGemini(p, system, messages, ctrl.signal);
      else reply = await callOpenAI(p, system, messages, ctrl.signal);
      await query(`UPDATE ai_providers SET last_ok_at = NOW(), last_error = NULL WHERE id = $1`, [p.id]).catch(() => {});
      console.log(`[ai] ${p.label || p.kind} (${p.model}) answered in ${Date.now() - t0}ms`);
      return { ok: true, reply, provider: p.label || p.kind, model: p.model };
    } catch (error) {
      const msg = error instanceof Error ? (error.name === 'AbortError' ? `timeout after ${timeoutMs}ms` : error.message) : String(error);
      lastError = `${p.label || p.kind}: ${msg}`;
      // Mark the failure so the admin console shows which provider is unhealthy; keep going.
      await query(`UPDATE ai_providers SET last_error = $1 WHERE id = $2`, [msg.slice(0, 400), p.id]).catch(() => {});
      console.warn(`[ai] provider #${p.id} ${p.label || p.kind} failed: ${msg.slice(0, 160)}`);
    } finally {
      clearTimeout(timer);
    }
  }
  return { ok: false, error: `All AI providers failed. Last error — ${lastError}` };
}

/** Send a tiny one-line prompt through one provider to check the key works (admin "Test" button). */
export async function testProvider(p: AiProvider): Promise<{ ok: boolean; message: string }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20_000);
  try {
    let reply = '';
    if (p.kind === 'anthropic') reply = await callAnthropic(p, 'Reply with one word.', [{ role: 'user', content: 'ping' }], ctrl.signal);
    else if (p.kind === 'gemini') reply = await callGemini(p, 'Reply with one word.', [{ role: 'user', content: 'ping' }], ctrl.signal);
    else reply = await callOpenAI(p, 'Reply with one word.', [{ role: 'user', content: 'ping' }], ctrl.signal);
    await query(`UPDATE ai_providers SET last_ok_at = NOW(), last_error = NULL WHERE id = $1`, [p.id]).catch(() => {});
    return { ok: true, message: `Works — replied “${reply.slice(0, 60)}”` };
  } catch (error) {
    const msg = error instanceof Error ? (error.name === 'AbortError' ? 'timeout' : error.message) : String(error);
    await query(`UPDATE ai_providers SET last_error = $1 WHERE id = $2`, [msg.slice(0, 400), p.id]).catch(() => {});
    return { ok: false, message: msg.slice(0, 200) };
  } finally { clearTimeout(timer); }
}
