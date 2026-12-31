/**
 * Browserless cloud job for the houses with a dedicated adapter (ENF CMNF, VideoCelebs).
 *
 * Runs ONLY inside a Browserless cloud browser session via POST /function.
 * It never executes on the local machine or on the app server. The session
 * warms the real origin first (clearing Cloudflare / Bunny challenges in a
 * stealth browser), then the page fetches the site's own WordPress REST feed
 * or listing pages with the challenge cookies already attached.
 *
 * Must stay self-contained (no imports) and backtick-free.
 */
export const SITE_ADAPTER_CODE = String.raw`
export default async ({ page, context }) => {
  const origin = context.origin;
  const adapter = context.adapter;
  const warmT0 = Date.now();
  const isChallenge = function (title) {
    return /just a moment|attention required|establishing a secure connection|checking your browser|enable javascript/i.test(title || '');
  };
  try {
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      try {
        if (req.isNavigationRequest()) return req.continue();
        const type = req.resourceType();
        if (type === 'script' || type === 'xhr' || type === 'fetch' || type === 'document') return req.continue();
        return req.abort();
      } catch (e) { try { req.continue(); } catch (_) {} }
    });
  } catch (e) {}
  // Warm the origin and wait for bot challenges to clear.
  let warmTitle = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    try { await page.goto(origin + '/', { waitUntil: 'domcontentloaded', timeout: 45000 }); } catch (e) {}
    const maxWait = 18000;
    const deadline = Date.now() + maxWait;
    do {
      await new Promise(function (r) { setTimeout(r, 900); });
      let state = { title: '', textLen: 0 };
      try { state = await page.evaluate(function () { return { title: document.title || '', textLen: (document.body ? (document.body.innerText || '').length : 0) }; }); } catch (e) {}
      warmTitle = state.title;
      if (!isChallenge(state.title) && state.textLen > 0) break;
    } while (Date.now() < deadline);
    if (!isChallenge(warmTitle)) break;
  }
  await new Promise(function (r) { setTimeout(r, 700); });

  const out = await page.evaluate(async function (ctx) {
    const origin = ctx.origin;
    const adapter = ctx.adapter;
    const known = new Set(ctx.knownUrls || []);
    const limit = Math.max(1, ctx.limit || 120);
    const pages = Math.max(1, ctx.pages || 3);
    const maxAlbums = Math.max(1, ctx.maxAlbums || 30);
    const budgetMs = ctx.budgetMs || 75000;
    const started = performance.now();

    const decode = function (s) {
      if (!s) return '';
      const el = document.createElement('textarea');
      el.innerHTML = String(s);
      return el.value;
    };
    const stripTags = function (html) {
      const d = document.createElement('div');
      d.innerHTML = html || '';
      return (d.textContent || '').replace(/\s+/g, ' ').trim();
    };
    const abs = function (u) { try { return new URL(u, origin).href; } catch (e) { return ''; } };
    const fetchText = async function (url) {
      const ctrl = new AbortController();
      const timer = setTimeout(function () { ctrl.abort(); }, 30000);
      try {
        const res = await fetch(url, { credentials: 'include', redirect: 'follow', signal: ctrl.signal, headers: { accept: 'text/html,application/xhtml+xml,application/xml,application/json;q=0.9,*/*;q=0.8' } });
        const text = await res.text();
        return { ok: res.ok, status: res.status, text: text, finalUrl: res.url || url };
      } catch (e) {
        return { ok: false, status: 0, text: '', error: String((e && e.message) || e) };
      } finally { clearTimeout(timer); }
    };

    /* ──────────────────────── ENF CMNF (WordPress, video posts only) ────────── */
    if (adapter === 'enfcmnf') {
      const catMap = {};
      const tagMap = {};
      const termRes = await Promise.all([
        fetchText(origin + '/wp-json/wp/v2/categories?per_page=100&_fields=id,name,slug'),
        fetchText(origin + '/wp-json/wp/v2/tags?per_page=100&_fields=id,name,slug'),
      ]);
      let errors = 0;
      try { for (const c of JSON.parse(termRes[0].text || '[]')) catMap[c.id] = c; } catch (e) { errors++; }
      try { for (const t of JSON.parse(termRes[1].text || '[]')) tagMap[t.id] = t; } catch (e) { errors++; }
      const records = [];
      let scanned = 0;
      const perPage = 50;
      // Scan deeper than one run's batch so later runs walk past already-known posts.
      const maxPages = ctx.backfill ? 60 : Math.min(40, Math.max(20, pages * 2));
      for (let p = 1; p <= maxPages; p++) {
        if (records.length >= limit || performance.now() - started > budgetMs) break;
        const res = await fetchText(origin + '/wp-json/wp/v2/posts?per_page=' + perPage + '&page=' + p + '&_fields=id,date,link,slug,title,excerpt,content,categories,tags');
        if (!res.ok) { errors++; break; }
        let posts;
        try { posts = JSON.parse(res.text); } catch (e) { errors++; break; }
        if (!Array.isArray(posts) || !posts.length) break;
        for (const post of posts) {
          if (records.length >= limit) break;
          scanned++;
          const html = (post.content && post.content.rendered) || '';
          if (!/<video[\s>]/i.test(html)) continue; // stories without a video are skipped
          const link = post.link || '';
          if (!link || known.has(link)) continue;
          const doc = new DOMParser().parseFromString(html, 'text/html');
          const sources = [];
          const posters = [];
          for (const v of Array.from(doc.querySelectorAll('video'))) {
            const poster = v.getAttribute('poster') || '';
            const srcs = Array.from(v.querySelectorAll('source')).map(function (s) { return s.getAttribute('src'); }).filter(Boolean);
            const direct = v.getAttribute('src');
            if (direct) srcs.unshift(direct);
            const mp4 = srcs.find(function (s) { return /^https?:\/\//i.test(s) && /\.mp4(\?|$)/i.test(s); });
            if (!mp4 || sources.indexOf(mp4) >= 0) continue;
            sources.push(mp4);
            posters.push(poster);
          }
          if (!sources.length) continue;
          const clone = doc.cloneNode(true);
          for (const f of Array.from(clone.querySelectorAll('figure, video, script, style, iframe'))) f.remove();
          const bodyText = (clone.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 1200);
          const fallbackDesc = stripTags((post.excerpt && post.excerpt.rendered) || '');
          const titleText = stripTags((post.title && post.title.rendered) || '') || 'Video';
          const terms = [];
          for (const cid of (post.categories || [])) if (catMap[cid]) terms.push(catMap[cid]);
          for (const tid of (post.tags || [])) if (tagMap[tid]) terms.push(tagMap[tid]);
          const seenSlugs = new Set();
          const categories = [];
          const category_links = [];
          for (const t of terms) {
            const nm = stripTags(t.name || '');
            if (!nm || seenSlugs.has(t.slug)) continue;
            seenSlugs.add(t.slug);
            categories.push(nm);
            category_links.push({ slug: t.slug, label: nm });
          }
          const images = posters.map(function (p) { return abs(p); }).filter(Boolean);
          records.push({
            type: 'video',
            url: link,
            slug: post.slug || '',
            name: titleText,
            title: titleText,
            description: bodyText || fallbackDesc || null,
            thumbnail_url: images[0] || null,
            images: images,
            embeds: sources,
            categories: categories,
            category_links: category_links,
            created_at: post.date ? (String(post.date).length <= 19 ? post.date + 'Z' : post.date) : null,
          });
        }
      }
      return { records: records, scanned: scanned, errors: errors, elapsedMs: Math.round(performance.now() - started) };
    }

    /* ─────────────────────────── VideoCelebs (KVS tube) ────────────────────── */
    if (adapter === 'videocelebs') {
      const maxListPages = ctx.backfill ? 500 : Math.min(30, Math.max(pages, 8));
      const maxCandidates = Math.max(20, Math.min(maxAlbums, 900));
      const candidates = [];
      const seen = new Set();
      let scanned = 0;
      let errors = 0;
      for (let p = 1; p <= maxListPages && candidates.length < maxCandidates; p++) {
        if (performance.now() - started > budgetMs * 0.42) break;
        const listUrl = origin + (p > 1 ? '/page/' + p : '/');
        const res = await fetchText(listUrl);
        if (!res.ok) { errors++; if (p > 1) break; continue; }
        const doc = new DOMParser().parseFromString(res.text, 'text/html');
        for (const a of Array.from(doc.querySelectorAll('a[href]'))) {
          if (candidates.length >= maxCandidates) break;
          const href = a.href || '';
          const mm = href.match(/^https?:\/\/videocelebs\.net\/([a-z0-9-]+)\.html/i);
          if (!mm) continue;
          const url = origin + '/' + mm[1] + '.html';
          if (seen.has(url)) continue;
          const img = a.querySelector('img') || (a.parentElement && a.parentElement.querySelector('img'));
          if (!img) continue;
          const thumbRaw = img.getAttribute('data-src') || img.getAttribute('data-original') || img.getAttribute('src') || '';
          const title = String(img.getAttribute('alt') || a.getAttribute('title') || a.textContent || '').replace(/\s+/g, ' ').trim();
          if (!title) continue;
          seen.add(url);
          scanned++;
          if (known.has(url)) continue;
          const parts = thumbRaw.match(/videos_screenshots\/(\d+)\/(\d+)\//);
          candidates.push({ url: url, slug: mm[1], title: title, thumb: thumbRaw ? abs(thumbRaw) : '', vid: parts ? parts[2] : '' });
        }
      }
      const records = [];
      let next = 0;
      const workerCount = Math.min(5, candidates.length || 1);
      const worker = async function () {
        for (;;) {
          if (next >= candidates.length || performance.now() - started > budgetMs) return;
          const item = candidates[next++];
          const res = await fetchText(item.url);
          if (!res.ok) { errors++; continue; }
          const html = res.text;
          const grab = function (key) {
            const re = new RegExp(key + ":\\s*'([^']*)'");
            const mm = html.match(re);
            return mm ? decode(mm[1]) : '';
          };
          const doc = new DOMParser().parseFromString(html, 'text/html');
          const h1 = doc.querySelector('h1');
          const title = (h1 && h1.textContent ? h1.textContent.trim() : '') || item.title;
          const metaDesc = doc.querySelector('meta[name="description"]') || doc.querySelector('meta[property="og:description"]');
          const description = metaDesc ? (metaDesc.getAttribute('content') || '').trim() : '';
          let poster = grab('preview_url');
          if (!poster) { const og = doc.querySelector('meta[property="og:image"]'); poster = og ? (og.getAttribute('content') || '') : ''; }
          if (!poster) poster = item.thumb;
          const sources = [];
          const alt = grab('video_alt_url');
          const sd = grab('video_url');
          if (alt) sources.push(abs(alt));
          if (sd && sd !== alt && sources.indexOf(abs(sd)) < 0) sources.push(abs(sd));
          // No direct file found: fall back to the site's own embed player.
          if (sources.length === 0 && item.vid) sources.push(origin + '/embed/' + item.vid);
          if (sources.length === 0) continue;
          let tags = [];
          let infoText = (doc.body ? doc.body.textContent || '' : '');
          let p = h1;
          for (let i = 0; i < 4 && p; i++) {
            p = p.parentElement;
            const txt = p ? (p.textContent || '') : '';
            if (p && /Tags\s*:/i.test(txt) && txt.length < 3000) {
              infoText = txt;
              tags = Array.from(p.querySelectorAll('a[href*="/tag/"], a[href*="/actress/"], a[href*="/movie/"], a[href*="/tv-show/"]')).map(function (a) {
                return { href: a.getAttribute('href') || '', label: (a.textContent || '').replace(/\s+/g, ' ').trim() };
              }).filter(function (t) { return t.label; });
              break;
            }
          }
          const seenSlug = new Set();
          const categories = [];
          const category_links = [];
          for (const t of tags) {
            const seg = t.href.split('/').filter(Boolean);
            let slug = (seg[seg.length - 1] || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
            if (seg[0] && seg[0] !== 'tag') slug = seg[0] + '-' + slug;
            const label = t.label;
            if (!slug || !label || seenSlug.has(slug)) continue;
            seenSlug.add(slug);
            categories.push(label);
            category_links.push({ slug: slug.slice(0, 60), label: label });
          }
          const dm = String(infoText).match(/\b(\d{2})\.(\d{2})\.(\d{4})\b/);
          const created = dm ? (dm[3] + '-' + dm[2] + '-' + dm[1] + 'T00:00:00Z') : null;
          const posterAbs = poster ? abs(poster) : '';
          records.push({
            type: 'video',
            url: item.url,
            slug: item.slug,
            name: title,
            title: title,
            description: description || null,
            thumbnail_url: posterAbs || null,
            images: posterAbs ? [posterAbs] : [],
            embeds: sources,
            categories: categories.slice(0, 12),
            category_links: category_links.slice(0, 12),
            created_at: created,
          });
        }
      };
      await Promise.all(Array.from({ length: workerCount }, worker));
      const order = {};
      candidates.forEach(function (c, i) { order[c.slug] = i; });
      records.sort(function (a, b) { return (order[a.slug] || 0) - (order[b.slug] || 0); });
      return { records: records, scanned: scanned, albumsFound: candidates.length, errors: errors, elapsedMs: Math.round(performance.now() - started) };
    }

    return { records: [], scanned: 0, errors: 1, elapsedMs: 0 };
  }, { origin: origin, adapter: adapter, knownUrls: context.knownUrls || [], limit: context.limit || 120, pages: context.pages || 3, maxAlbums: context.maxAlbums || 30, budgetMs: context.budgetMs || 75000, backfill: context.backfill === true });

  return Object.assign({}, out, { warmMs: Date.now() - warmT0, warmTitle: warmTitle });
};
`;
