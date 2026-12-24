/**
 * Frame-capture job executed inside a Browserless cloud browser session.
 * Visits each embed page, seeks the video to a distinct timestamp and returns a
 * JPEG screenshot (base64) cropped to the visible picture. Used to guarantee every
 * video inside a multi-video post has its own cover.
 *
 * Item: { id: string, embedUrl: string, seek: number (0..1 fraction of duration) }
 * Returns: { results: [{ id, ok, jpegBase64?, width?, height?, ms, error? }] }
 */
export const BROWSER_CAPTURE_CODE = String.raw`
export default async ({ page, context }) => {
  const items = context.items || [];
  const budgetMs = context.budgetMs || 80000;
  const started = Date.now();
  const results = [];
  const remaining = [];
  await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (Date.now() - started > budgetMs) { for (let j = i; j < items.length; j++) remaining.push(items[j]); break; }
    const t0 = Date.now();
    try {
      await page.goto(it.embedUrl, { waitUntil: 'domcontentloaded', timeout: 25000 });
      await page.waitForSelector('video', { timeout: 12000 });
      const info = await page.evaluate(async function (frac) {
        const v = document.querySelector('video');
        if (!v) return { err: 'no-video' };
        try { v.muted = true; v.playsInline = true; } catch (e) {}
        const ready = await new Promise(function (resolve) {
          if (v.readyState >= 1) return resolve(true);
          let done = false;
          const fin = function () { if (!done) { done = true; resolve(true); } };
          v.addEventListener('loadedmetadata', fin, { once: true });
          setTimeout(fin, 7000);
        });
        let dur = Number.isFinite(v.duration) ? v.duration : 0;
        let target = 1.5;
        if (dur > 2) {
          if (frac <= 0) {
            // Deterministic per-video offset from the id hash passed through frac sign.
            target = Math.min(Math.max(0.6, dur * 0.12), Math.max(0.6, dur - 0.5));
          } else {
            target = Math.min(Math.max(0.6, dur * frac), Math.max(0.6, dur - 0.5));
          }
        }
        try { v.currentTime = target; } catch (e) {}
        await new Promise(function (resolve) {
          let done = false;
          const fin = function () { if (!done) { done = true; resolve(); } };
          v.addEventListener('seeked', fin, { once: true });
          setTimeout(fin, 6000);
        });
        try { await v.play(); } catch (e) {}
        await new Promise(function (r) { setTimeout(r, 450); });
        try { v.pause(); } catch (e) {}
        const r = v.getBoundingClientRect();
        const vw = v.videoWidth || r.width;
        const vh = v.videoHeight || r.height;
        // object-fit: contain — compute the visible picture rect inside the element box
        const boxRatio = r.width / Math.max(1, r.height);
        const vidRatio = vw / Math.max(1, vh);
        let cw = r.width, ch = r.height, cx = r.left, cy = r.top;
        if (vidRatio > boxRatio) { ch = r.width / vidRatio; cy = r.top + (r.height - ch) / 2; }
        else { cw = r.height * vidRatio; cx = r.left + (r.width - cw) / 2; }
        return { dur: dur, target: target, vw: vw, vh: vh, x: Math.max(0, cx), y: Math.max(0, cy), w: Math.max(24, cw), h: Math.max(24, ch) };
      }, it.seek);
      if (info.err) { results.push({ id: it.id, ok: false, error: info.err, ms: Date.now() - t0 }); continue; }
      const clip = { x: Math.round(info.x), y: Math.round(info.y), width: Math.round(Math.min(info.w, 1280 - info.x)), height: Math.round(Math.min(info.h, 800 - info.y)) };
      if (clip.width < 16 || clip.height < 16) { results.push({ id: it.id, ok: false, error: 'empty-clip', ms: Date.now() - t0 }); continue; }
      const buf = await page.screenshot({ type: 'jpeg', quality: 72, clip: clip });
      results.push({ id: it.id, ok: true, jpegBase64: buf.toString('base64'), width: clip.width, height: clip.height, ms: Date.now() - t0 });
    } catch (e) {
      results.push({ id: it.id, ok: false, error: String((e && e.message) || e).slice(0, 200), ms: Date.now() - t0 });
    }
  }
  return { results: results, remaining: remaining, elapsedMs: Date.now() - started };
};
`;
