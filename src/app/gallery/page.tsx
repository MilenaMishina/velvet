import { redirect } from 'next/navigation';

/** The old Gallery is now Velvet Threads. Keep the old URL alive. */
export default function GalleryPage() {
  redirect('/threads');
}
