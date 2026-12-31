/** Instant navigation feedback while a dynamic page renders: a branded skeleton stage. */
export default function Loading() {
  return (
    <div className="mx-auto max-w-[1720px] px-4 py-10 sm:px-6 lg:px-8" aria-busy="true" aria-label="Loading">
      {/* Masthead shimmer: kicker pill + display line, mirroring the PageHero rhythm */}
      <div className="mb-9 flex items-center gap-4">
        <div className="skeleton-shimmer size-12 rounded-2xl" />
        <div className="space-y-2.5">
          <div className="skeleton-shimmer h-3.5 w-28 rounded-pill" />
          <div className="skeleton-shimmer h-7 w-56 rounded-lg sm:w-80" />
        </div>
        <div className="skeleton-shimmer ml-auto hidden h-9 w-36 rounded-pill sm:block" />
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-5">
        {Array.from({ length: 10 }).map((_, i) => (
          <div key={i} className="animate-fade-up space-y-2" style={{ animationDelay: `${Math.min(i, 9) * 45}ms` }}>
            <div className="skeleton-shimmer aspect-[3/4] w-full rounded-card" />
            <div className="skeleton-shimmer h-3 w-4/5 rounded-pill" />
            <div className="skeleton-shimmer h-3 w-2/5 rounded-pill" />
          </div>
        ))}
      </div>
    </div>
  );
}
