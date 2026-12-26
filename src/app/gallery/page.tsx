import type { Metadata } from 'next';
import { Sparkles } from 'lucide-react';

import { GalleryLightbox } from '@/components/GalleryLightbox';
import { getSettings } from '@/lib/db';
import { listGallery } from '@/lib/queries';

export const metadata: Metadata = { title: 'Gallery', description: 'Hand-picked photo sets from the Velvet editors.' };
export const dynamic = 'force-dynamic';

export default async function GalleryPage() {
  const [items, settings] = await Promise.all([listGallery(true), getSettings()]);
  return (
    <div className="mx-auto max-w-[1720px] px-4 py-10 sm:px-6 lg:px-8">
      <div className="max-w-2xl">
        <h1 className="inline-flex items-center gap-2.5 font-display text-3xl font-extrabold tracking-[-0.04em] sm:text-5xl">
          <Sparkles className="size-7 text-brass" aria-hidden />
          {settings.gallery_heading || 'The Gallery'}
        </h1>
        <p className="mt-3 text-foreground-muted">{settings.gallery_subheading || 'Hand-picked photo sets, uploaded by the Velvet editors.'}</p>
      </div>

      {items.length === 0 ? (
        <div className="mt-10 rounded-card border border-dashed border-line-strong bg-surface/50 p-10 text-center">
          <p className="font-display text-xl font-extrabold">No gallery sets yet</p>
          <p className="mt-1 text-sm text-foreground-muted">Editors upload photos from the admin console — they will appear here.</p>
        </div>
      ) : (
        <GalleryLightbox items={items} />
      )}
    </div>
  );
}
