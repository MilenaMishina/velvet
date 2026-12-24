/** Instant navigation feedback while a dynamic page renders (skeleton grid). */
export default function Loading() {
  return (
    <div className="mx-auto max-w-[1720px] px-4 py-8 sm:px-6 lg:px-8" aria-busy="true" aria-label="Loading">
      <div className="mb-8 flex items-center gap-3">
        <div className="skeleton size-12 rounded-full" />
        <div className="space-y-2">
          <div className="skeleton h-5 w-40" />
          <div className="skeleton h-3 w-64" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-5">
        {Array.from({ length: 10 }).map((_, i) => (
          <div key={i} className="space-y-2">
            <div className="skeleton aspect-[3/4] w-full rounded-card" />
            <div className="skeleton h-3 w-4/5" />
            <div className="skeleton h-3 w-2/5" />
          </div>
        ))}
      </div>
    </div>
  );
}
