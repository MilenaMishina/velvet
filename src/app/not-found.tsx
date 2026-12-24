import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-4 text-center">
      <p className="font-display text-7xl font-extrabold tracking-[-0.05em] text-foreground-subtle">404</p>
      <h1 className="mt-2 font-display text-2xl font-extrabold">This page slipped out of the index</h1>
      <p className="mt-2 text-sm text-foreground-muted">The post may have been removed by its publisher or never existed.</p>
      <Link href="/" className="signal-gradient mt-6 rounded-pill px-6 py-2.5 text-sm font-extrabold text-primary-foreground shadow-glow">Back to the houses</Link>
    </div>
  );
}
