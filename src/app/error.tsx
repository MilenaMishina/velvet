'use client';

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-4 text-center">
      <h1 className="font-display text-2xl font-extrabold">Something broke on our side</h1>
      <p className="mt-2 text-sm text-foreground-muted">The page could not load. Try again in a moment.</p>
      <button onClick={() => reset()} className="signal-gradient mt-6 rounded-pill px-6 py-2.5 text-sm font-extrabold text-primary-foreground shadow-glow">Try again</button>
    </div>
  );
}
