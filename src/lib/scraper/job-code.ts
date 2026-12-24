/**
 * Source code executed INSIDE a Browserless cloud browser session via POST /function.
 * Never runs locally. Must stay self-contained (no imports) and backtick-free so it
 * can live inside this template literal.
 *
 * Item types: sitemap | listing | post | feed | feed_index | category
 */
export const BROWSER_JOB_CODE = String.raw`
export default async ({ page, context }) => {
  const origin = context.site;
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    try {
      const u = req.url();
      if (req.isNavigationRequest() || u.startsWith('https://downloaddirect.xyz') || u.startsWith(origin)) req.continue();
      else req.abort();
    } catch (e) { try { req.continue(); } catch (_) {} }
  });
  let navMs = 0;
  const t0 = Date.now();
  const warm = [origin + '/', origin + '/sitemap.xml'];
  for (const w of warm) {
    try { await page.goto(w, { waitUntil: 'domcontentloaded', timeout: 20000 }); break; }
    catch (e) { try { await new Promise(function (r) { setTimeout(r, 400); }); } catch (_) {} }
  }
  navMs = Date.now() - t0;
  const out = await page.evaluate(browserMain, { items: context.items, concurrency: context.concurrency || 6, budgetMs: context.budgetMs || 75000, origin });
  return Object.assign({}, out, { navMs: navMs });
};

async function browserMain(args) {
  const items = args.items || [];
  const concurrency = args.concurrency || 6;
  const budgetMs = args.budgetMs || 75000;
  const origin = args.origin;
  const started = performance.now();
  const pending = items.slice();
  const results = [];
  const remaining = [];

  const uniq = function (arr) {
    const seen = new Set(); const out = [];
    for (const x of arr || []) { if (x == null || x === '') continue; const k = typeof x === 'string' ? x : JSON.stringify(x); if (seen.has(k)) continue; seen.add(k); out.push(x); }
    return out;
  };
  const abs = function (h) { try { return new URL(h, origin).href; } catch (e) { return h; } };
  const decodeImg = function (src) {
    if (!src) return null;
    try { const u = new URL(src, origin); if (u.pathname === '/_next/image') { const inner = u.searchParams.get('url'); if (inner) return inner; } return u.href; } catch (e) { return src; }
  };
  const cleanDate = function (s) { if (!s) return null; const t = String(s).replace(/^\$D/, '').trim(); return t || null; };
  const cleanEmbed = function (e) {
    if (typeof e !== 'string') return null;
    let s = e.trim(); if (!s) return null;
    if (s.startsWith('://')) s = 'https:' + s;
    s = s.replace(/^https?:\/\/[^/]+\/:\/\//, 'https://');
    try { const u = new URL(s); return /^https?:$/.test(u.protocol) ? u.href : null; } catch (x) { return null; }
  };
  const cleanEmbeds = function (arr) { return uniq((arr || []).map(cleanEmbed).filter(Boolean)); };
  const metaMap = function (doc) {
    const m = {};
    for (const el of doc.querySelectorAll('meta[property],meta[name]')) { const k = el.getAttribute('property') || el.getAttribute('name'); const v = el.getAttribute('content'); if (k && v != null && m[k] === undefined) m[k] = v; }
    return m;
  };
  const flightOf = function (doc) {
    let raw = '';
    for (const s of doc.querySelectorAll('script')) { const t = s.textContent || ''; if (t.includes('self.__next_f.push')) raw += t; }
    const re = /self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g;
    let m; let out = '';
    while ((m = re.exec(raw))) { try { out += JSON.parse('"' + m[1] + '"'); } catch (e) { out += m[1]; } }
    return out;
  };
  const balanced = function (text, start) {
    const open = text[start]; const close = open === '{' ? '}' : ']';
    let depth = 0; let inStr = false; let esc = false;
    for (let i = start; i < text.length; i++) {
      const c = text[i];
      if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; }
      else if (c === '"') inStr = true;
      else if (c === open) depth++;
      else if (c === close) { depth--; if (depth === 0) return text.slice(start, i + 1); }
    }
    return null;
  };
  const tryParse = function (s) {
    if (!s) return null;
    try { return JSON.parse(s); } catch (e) {
      try { return JSON.parse(s.replace(/:\s*\$undefined/g, ':null').replace(/"\$D(?=\d{4}-)/g, '"')); } catch (e2) { return null; }
    }
  };
  const grab = function (flight, key) {
    const out = []; const needle = '"' + key + '":'; let p = 0;
    while ((p = flight.indexOf(needle, p)) >= 0) {
      let i = p + needle.length; while (i < flight.length && /\s/.test(flight[i])) i++;
      const ch = flight[i];
      if (ch === '{' || ch === '[') { const js = balanced(flight, i); const val = tryParse(js); if (val != null) out.push(val); }
      p = i + 1;
    }
    return out;
  };
  const compactFeed = function (o) {
    return {
      _id: o._id || null, slug: o.slug || null, title: o.title || null,
      channelId: o.channelId || null, channelName: o.channelName || null, username: o.username || null, avatar: o.avatar || null,
      content: o.content || null, metaTitle: o.metaTitle || null, metaDescription: o.metaDescription || null,
      tags: Array.isArray(o.tags) ? o.tags : null,
      mediaItems: Array.isArray(o.mediaItems) ? o.mediaItems.map(function (m) { return { id: m && m.id, type: m && m.type, url: m && m.url, videoId: m && m.videoId, videoUrl: m && m.videoUrl, thumbnailUrl: m && m.thumbnailUrl, duration: m && m.duration }; }) : [],
      createdAt: o.createdAt || null, updatedAt: o.updatedAt || null,
    };
  };
  const harvestFeeds = function (flight) {
    const out = [];
    for (const o of grab(flight, 'feed')) if (o && o.slug && Array.isArray(o.mediaItems)) out.push(compactFeed(o));
    for (const arr of grab(flight, 'feeds')) { if (Array.isArray(arr)) for (const o of arr) if (o && o.slug && Array.isArray(o.mediaItems)) out.push(compactFeed(o)); }
    return out;
  };
  const ldNodes = function (doc) {
    const out = [];
    for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
      try { const j = JSON.parse(s.textContent); if (j && Array.isArray(j['@graph'])) out.push.apply(out, j['@graph']); else out.push(j); } catch (e) {}
    }
    return out.filter(Boolean);
  };

  const extractPost = function (doc, finalUrl, itemUrl) {
    const flight = flightOf(doc);
    const slug = ((itemUrl || finalUrl).split('/post/')[1] || '').split(/[?#]/)[0];
    const cands = grab(flight, 'post').filter(function (o) { return o && typeof o === 'object' && !Array.isArray(o); });
    const post = cands.find(function (o) { return o.slug === slug; }) || cands.find(function (o) { return Array.isArray(o.embeds) || Array.isArray(o.images); }) || cands[0] || null;
    const nodes = ldNodes(doc);
    const webpage = nodes.find(function (n) { return n['@type'] === 'WebPage'; }) || null;
    const videos = [];
    for (const n of nodes) {
      if (n['@type'] === 'VideoObject') videos.push(n);
      const v = n.video;
      if (Array.isArray(v)) { for (const x of v) if (x && typeof x === 'object') videos.push(x); }
      else if (v && typeof v === 'object') videos.push(v);
    }
    const crumbs = nodes.find(function (n) { return n['@type'] === 'BreadcrumbList'; }) || null;
    const meta = metaMap(doc);
    const h1El = doc.querySelector('h1');
    const h1 = h1El ? h1El.textContent.trim() : null;
    const iframes = Array.from(doc.querySelectorAll('iframe')).map(function (f) { return f.getAttribute('src'); }).filter(Boolean).map(abs);
    const domCats = Array.from(doc.querySelectorAll('article a[href^="/category/"]')).map(function (a) {
      const sp = a.querySelector('span');
      return { slug: a.getAttribute('href').replace('/category/', ''), label: (sp ? sp.textContent : a.textContent).trim() };
    });
    const related = uniq(Array.from(doc.querySelectorAll('a[href^="/post/"]')).map(function (a) { return a.getAttribute('href'); }).filter(function (h) { return h && h.startsWith('/post/') && !h.endsWith('/post/' + slug); }).map(abs));
    const videoObjects = videos.map(function (v) {
      return { name: v.name || null, description: v.description || null, thumbnail_urls: Array.isArray(v.thumbnailUrl) ? v.thumbnailUrl : (v.thumbnailUrl ? [v.thumbnailUrl] : []), upload_date: v.uploadDate || null, content_url: v.contentUrl || null, embed_url: v.embedUrl || null };
    });
    const images = uniq([].concat(
      (post && Array.isArray(post.images)) ? post.images : [],
      videoObjects.flatMap(function (v) { return v.thumbnail_urls; }),
      meta['og:image'] ? [meta['og:image']] : [],
      meta['twitter:image'] ? [meta['twitter:image']] : [],
      (webpage && webpage.image) ? (Array.isArray(webpage.image) ? webpage.image : [webpage.image]) : []
    ));
    const embeds = cleanEmbeds([].concat((post && Array.isArray(post.embeds)) ? post.embeds : [], iframes));
    const postCats = (post && Array.isArray(post.categories)) ? post.categories : [];
    const postLabels = (post && Array.isArray(post.categoryLabels)) ? post.categoryLabels : null;
    let categoryLinks;
    if (post && Array.isArray(post.categoryLinks) && post.categoryLinks.length) categoryLinks = post.categoryLinks;
    else if (postLabels && postLabels.length === postCats.length) categoryLinks = postCats.map(function (slug, i) { return { slug: slug, displaySlug: slug, label: postLabels[i] || slug }; });
    else if (domCats.length) categoryLinks = domCats.map(function (c) { return { slug: c.slug, displaySlug: c.slug, label: c.label }; });
    else categoryLinks = postCats.map(function (slug) { return { slug: slug, displaySlug: slug, label: slug }; });
    let categories;
    if (postLabels && postLabels.length) categories = postLabels;
    else if (post && Array.isArray(post.categoryLinks) && postCats.length) categories = postCats;
    else if (domCats.length) categories = uniq(domCats.map(function (c) { return c.label; }));
    else categories = uniq(categoryLinks.map(function (c) { return c.label; }));
    const canEl = doc.querySelector('link[rel="canonical"]');
    return {
      type: 'post', url: origin + '/post/' + slug, slug: slug,
      name: h1 || (post && post.name) || (webpage && webpage.name) || null,
      title: (post && post.title) || meta['og:title'] || meta['twitter:title'] || doc.title || null,
      description: (post && post.description) || meta['og:description'] || meta.description || (webpage && webpage.description) || null,
      post_description: (post && post.postDescription) || null,
      thumbnail_url: images[0] || null,
      images: images, embeds: embeds, categories: categories, category_links: categoryLinks,
      created_at: cleanDate(post && post.createdAt) || (webpage && webpage.datePublished) || (videoObjects[0] && videoObjects[0].upload_date) || null,
      updated_at: cleanDate(post && post.updatedAt) || (webpage && webpage.dateModified) || null,
      related_urls: related, video_objects: videoObjects,
      og: { title: meta['og:title'] || null, description: meta['og:description'] || null, image: meta['og:image'] || null, image_alt: meta['og:image:alt'] || null, type: meta['og:type'] || null },
      canonical: canEl ? canEl.href : null,
      breadcrumbs: crumbs && Array.isArray(crumbs.itemListElement) ? crumbs.itemListElement.map(function (i) { return i.name; }) : null,
    };
  };

  const extractFeedDetail = function (doc, finalUrl, itemUrl) {
    const flight = flightOf(doc);
    const slug = ((itemUrl || finalUrl).split('/feed/')[1] || '').split(/[?#]/)[0];
    const block = doc.querySelector('main .p-6') || doc.querySelector('main') || doc.body;
    const h1 = block.querySelector('h1') || doc.querySelector('h1');
    const title = h1 ? h1.textContent.trim() : null;
    let channel = null;
    const chA = block.querySelector('a[href^="/channels/"]');
    if (chA) {
      const href = chA.getAttribute('href'); const h3 = chA.querySelector('h3'); const p = chA.querySelector('p'); const img = chA.querySelector('img');
      channel = { url: abs(href), username: href.replace('/channels/', '').split('/')[0] || null, name: h3 ? h3.textContent.trim() : null, handle: p ? p.textContent.trim() : null, avatar_url: img ? decodeImg(img.getAttribute('src')) : null };
    }
    const prose = block.querySelector('.prose');
    const content = prose ? prose.textContent.replace(/\s+\n/g, '\n').trim() : null;
    const watchTags = []; const seenT = new Set();
    for (const a of block.querySelectorAll('a[href^="/watch/"]')) { const href = a.getAttribute('href'); const tslug = href.replace('/watch/', '').split('/')[0]; if (!tslug || seenT.has(tslug)) continue; seenT.add(tslug); watchTags.push({ slug: tslug, label: a.textContent.trim() }); }
    const embeds = Array.from(block.querySelectorAll('iframe')).map(function (f) { return f.getAttribute('src'); }).filter(Boolean).map(abs);
    const related = uniq(Array.from(doc.querySelectorAll('a[href^="/feed/"]')).map(function (a) { return a.getAttribute('href'); }).filter(function (h) { return h && h.startsWith('/feed/') && !/^\/feed\/(page\/\d+)?$/.test(h) && h !== '/feed/' + slug; }).map(abs));
    const meta = metaMap(doc); const canEl = doc.querySelector('link[rel="canonical"]');
    return { type: 'feed', url: origin + '/feed/' + slug, slug: slug, title: title, content: content, meta_description: meta.description || meta['og:description'] || null, canonical: canEl ? canEl.href : null, channel: channel, watch_tags: watchTags, embed_urls: embeds, related_urls: related, harvested: harvestFeeds(flight) };
  };

  const extractFeedIndex = function (doc, finalUrl, itemUrl) {
    const flight = flightOf(doc);
    const m = (itemUrl || '').match(/\/feed\/page\/(\d+)/); const curPage = m ? +m[1] : 1;
    const nums = Array.from(doc.querySelectorAll('a[href^="/feed/page/"]')).map(function (a) { const mm = a.getAttribute('href').match(/\/feed\/page\/(\d+)/); return mm ? +mm[1] : null; }).filter(function (n) { return n && n > 0; });
    const next = nums.includes(curPage + 1) ? origin + '/feed/page/' + (curPage + 1) : null;
    return { type: 'feed_index', url: origin + (curPage === 1 ? '/feed' : '/feed/page/' + curPage), page: curPage, next_url: next, harvested: harvestFeeds(flight) };
  };

  const extractListing = function (doc, finalUrl, itemUrl) {
    const nodes = ldNodes(doc); const ld = nodes.find(function (n) { return n && n.mainEntity; }) || null;
    const meta = metaMap(doc);
    const m = String(itemUrl || finalUrl).match(/\/page\/(\d+)/); const curPage = m ? +m[1] : 1;
    const items = [];
    const me = ld && ld.mainEntity;
    if (me && Array.isArray(me.itemListElement)) { for (const it of me.itemListElement) { const node = it && it.item && typeof it.item === 'object' ? it.item : it || {}; items.push({ url: node.url || (it && it.url) || null, name: node.name || (it && it.name) || null }); } }
    if (!items.length) {
      const seen = new Set();
      for (const a of doc.querySelectorAll('a[href^="/post/"]')) {
        const h = a.getAttribute('href'); if (!h || !/^\/post\/[^/]+$/.test(h) || seen.has(h)) continue; seen.add(h);
        const img = a.querySelector('img'); const h3 = a.querySelector('h3');
        items.push({ url: abs(h), name: h3 ? h3.textContent.trim() : (img ? img.getAttribute('alt') : null) || null });
      }
    }
    let next = null; const want = '/page/' + (curPage + 1);
    if (Array.from(doc.querySelectorAll('a[href]')).some(function (a) { return a.getAttribute('href') === want; })) next = origin + want;
    const h1 = doc.querySelector('main h1') || doc.querySelector('h1');
    return { type: 'listing', url: origin + '/page/' + curPage, page: curPage, name: (h1 ? h1.textContent.trim() : ((doc.title || '').trim() || null)), description: meta.description || null, next_url: next, posts: items };
  };

  const extractCategory = function (doc, finalUrl, itemUrl) {
    const nodes = ldNodes(doc);
    const collection = nodes.find(function (n) { return n && n['@type'] === 'CollectionPage'; }) || null;
    const ld = nodes.find(function (n) { return n && n.mainEntity; }) || nodes.find(function (n) { return n && n.headline; }) || null;
    const person = nodes.find(function (n) { return n && n['@type'] === 'Person'; }) || null;
    const meta = metaMap(doc); const h1 = doc.querySelector('main h1') || doc.querySelector('h1'); const h2 = doc.querySelector('main h2') || doc.querySelector('h2');
    const canEl = doc.querySelector('link[rel="canonical"]'); const canonical = canEl ? canEl.href : null;
    const fUrl = finalUrl || itemUrl || ''; const src = canonical && canonical.includes('/category/') ? canonical : fUrl;
    const slugM = src.match(/\/category\/([^/?#]+)/); const slug = slugM ? slugM[1] : null;
    const items = []; const me = ld && ld.mainEntity;
    if (me && Array.isArray(me.itemListElement)) { for (const it of me.itemListElement) { const node = it && it.item && typeof it.item === 'object' ? it.item : it || {}; items.push({ url: node.url || (it && it.url) || node['@id'] || null, name: node.name || (it && it.name) || null }); } }
    const pM = fUrl.match(/\/category\/[^/?#]+\/(\d+)/); const curPage = pM ? +pM[1] : 1;
    const nums = Array.from(doc.querySelectorAll('a[href*="/category/"]')).map(function (a) { const mm = a.getAttribute('href').match(/\/category\/([^/]+)\/(\d+)$/); return mm && mm[1] === slug ? +mm[2] : null; }).filter(function (n) { return n; });
    const next = nums.includes(curPage + 1) ? origin + '/category/' + slug + '/' + (curPage + 1) : null;
    return { type: 'category', url: origin + '/category/' + slug, slug: slug, name: h1 ? h1.textContent.trim() : ((ld && ld.headline) || null), description: (ld && ld.description) || (person && person.description) || (collection && collection.description) || meta.description || null, page: curPage, next_url: next, posts: items };
  };

  const processItem = async function (item) {
    const t = performance.now();
    const base = { type: item.type, url: item.url };
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(function () { ctrl.abort(); }, 30000);
      let res;
      try { res = await fetch(item.url, { headers: { accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' }, credentials: 'include', redirect: 'follow', signal: ctrl.signal }); }
      finally { clearTimeout(timer); }
      const status = res.status; const finalUrl = res.url || item.url; const text = await res.text(); const ms = Math.round(performance.now() - t);
      if (item.type === 'sitemap') {
        const urls = []; const re = /<loc>\s*([^<\s]+)\s*<\/loc>/g; let mm; while ((mm = re.exec(text))) urls.push(mm[1]);
        return Object.assign({}, base, { ok: status === 200, status: status, final_url: finalUrl, urls: urls, ms: ms }, status !== 200 ? { error: 'HTTP ' + status } : {});
      }
      if (status !== 200) return Object.assign({}, base, { ok: false, status: status, final_url: finalUrl, error: 'HTTP ' + status, ms: ms });
      const doc = new DOMParser().parseFromString(text, 'text/html');
      const ttl = (doc.title || '').toLowerCase();
      if (ttl.includes('just a moment') || ttl.includes('attention required') || ttl.includes('checking your browser')) return Object.assign({}, base, { ok: false, status: status, final_url: finalUrl, error: 'challenge_page', ms: ms });
      let rec;
      switch (item.type) {
        case 'post': rec = extractPost(doc, finalUrl, item.url); break;
        case 'feed': rec = extractFeedDetail(doc, finalUrl, item.url); break;
        case 'feed_index': rec = extractFeedIndex(doc, finalUrl, item.url); break;
        case 'listing': rec = extractListing(doc, finalUrl, item.url); break;
        case 'category': rec = extractCategory(doc, finalUrl, item.url); break;
        default: rec = { type: item.type };
      }
      rec.ok = true; rec.queue_url = item.url; rec.http_status = status; rec.final_url = finalUrl; rec.ms = ms;
      return rec;
    } catch (e) { return Object.assign({}, base, { ok: false, error: String((e && e.message) || e), ms: Math.round(performance.now() - t) }); }
  };

  const worker = async function () {
    for (;;) {
      if (performance.now() - started > budgetMs) break;
      const item = pending.shift(); if (!item) break;
      results.push(await processItem(item));
    }
  };
  const n = Math.max(1, Math.min(concurrency, pending.length || 1));
  await Promise.all(Array.from({ length: n }, worker));
  while (pending.length) remaining.push(pending.shift());
  return { results: results, remaining: remaining, elapsedMs: Math.round(performance.now() - started) };
}
`;
