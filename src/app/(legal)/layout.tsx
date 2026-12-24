export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
      <article className="panel rounded-card p-6 sm:p-9 [&_h1]:font-display [&_h1]:text-3xl [&_h1]:font-extrabold [&_h1]:tracking-[-0.03em] [&_h2]:mt-6 [&_h2]:font-display [&_h2]:text-lg [&_h2]:font-extrabold [&_p]:mt-3 [&_p]:text-sm [&_p]:leading-relaxed [&_p]:text-foreground-muted [&_li]:mt-1.5 [&_li]:text-sm [&_li]:text-foreground-muted [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5">
        {children}
      </article>
    </div>
  );
}
