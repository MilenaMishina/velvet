export type PostSort = 'newest' | 'trending' | 'liked' | 'viewed' | 'oldest';

export const routes = {
  home: '/',
  site: (siteId: string) => `/s/${encodeURIComponent(siteId)}`,
  watch: (postId: string, mediaId?: string) => `/watch/${encodeURIComponent(postId)}${mediaId ? `?v=${encodeURIComponent(mediaId)}` : ''}`,
  gallery: '/threads',
  threads: '/threads',
  live: '/live',
  trending: '/trending',
  category: (slug: string) => `/category/${encodeURIComponent(slug)}`,
  search: (q?: string) => (q ? `/search?q=${encodeURIComponent(q)}` : '/search'),
  login: (next?: string) => (next ? `/login?next=${encodeURIComponent(next)}` : '/login'),
  signup: (next?: string) => (next ? `/signup?next=${encodeURIComponent(next)}` : '/signup'),
  likes: '/likes',
  random: '/random',
  admin: '/admin',
  legal: {
    about: '/about',
    terms: '/terms',
    privacy: '/privacy',
    dmca: '/dmca',
    '2257': '/2257',
    contact: '/contact',
  },
} as const;
