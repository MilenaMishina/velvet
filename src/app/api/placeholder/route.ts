import type { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * GET /api/placeholder?seed=anything
 *
 * Generates a deterministic, abstract SVG thumbnail from the seed. Used by the
 * admin "Safe mode" switches so sample videos and live rooms show random,
 * non-explicit thumbnails instead of real posters — nothing is fetched from
 * any external host and no real photo is stored in the app.
 */

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeSvg(seed: string): string {
  const rand = mulberry32(hashString(seed));
  const hueA = Math.floor(rand() * 360);
  const hueB = (hueA + 70 + Math.floor(rand() * 170)) % 360;
  const hueC = (hueB + 50 + Math.floor(rand() * 130)) % 360;
  const angle = Math.floor(rand() * 180);

  const blobs: string[] = [];
  for (let i = 0; i < 4; i += 1) {
    const cx = Math.round(rand() * 720);
    const cy = Math.round(rand() * 960);
    const r = Math.round(180 + rand() * 300);
    const hue = [hueA, hueB, hueC][i % 3]!;
    const light = 45 + Math.round(rand() * 20);
    blobs.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="hsl(${hue} 85% ${light}%)" opacity="${(0.28 + rand() * 0.3).toFixed(2)}" filter="url(#soft)" />`);
  }

  const rings: string[] = [];
  for (let i = 0; i < 3; i += 1) {
    const cx = Math.round(80 + rand() * 560);
    const cy = Math.round(120 + rand() * 700);
    const r = Math.round(50 + rand() * 180);
    rings.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="hsl(${i % 2 ? hueB : hueC} 90% 72%)" stroke-width="${(1 + rand() * 2).toFixed(1)}" opacity="${(0.22 + rand() * 0.25).toFixed(2)}" />`);
  }

  const dots: string[] = [];
  for (let i = 0; i < 18; i += 1) {
    const cx = Math.round(rand() * 720);
    const cy = Math.round(rand() * 960);
    const r = (0.8 + rand() * 2.2).toFixed(1);
    dots.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff" opacity="${(0.12 + rand() * 0.4).toFixed(2)}" />`);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="960" viewBox="0 0 720 960" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Sample thumbnail">
  <defs>
    <linearGradient id="bg" gradientTransform="rotate(${angle} 0.5 0.5)">
      <stop offset="0" stop-color="hsl(${hueA} 42% 12%)" />
      <stop offset="0.55" stop-color="hsl(${hueB} 40% 10%)" />
      <stop offset="1" stop-color="hsl(${hueC} 38% 8%)" />
    </linearGradient>
    <filter id="soft" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="60" />
    </filter>
    <radialGradient id="vig" cx="50%" cy="42%" r="72%">
      <stop offset="0.45" stop-color="#000" stop-opacity="0" />
      <stop offset="1" stop-color="#000" stop-opacity="0.55" />
    </radialGradient>
    <pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse">
      <path d="M 48 0 L 0 0 0 48" fill="none" stroke="hsl(${hueB} 70% 80%)" stroke-width="0.6" opacity="0.09" />
    </pattern>
  </defs>
  <rect width="720" height="960" fill="url(#bg)" />
  ${blobs.join('\n  ')}
  <rect width="720" height="960" fill="url(#grid)" />
  ${rings.join('\n  ')}
  ${dots.join('\n  ')}
  <rect width="720" height="960" fill="url(#vig)" />
</svg>`;
}

export async function GET(request: NextRequest) {
  const seed = (request.nextUrl.searchParams.get('seed') || 'velvet').slice(0, 80);
  const svg = makeSvg(seed);
  return new Response(svg, {
    status: 200,
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
