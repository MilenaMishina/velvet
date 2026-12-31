import { cn } from '@/lib/utils';

/**
 * AuthScene — the backdrop and centring frame for the login, signup and admin
 * login pages. Just the velvet aurora spotlight and the form column: the old
 * character art has been removed, so only the brand logo carries a face.
 */
export function AuthScene({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('auth-scene relative isolate overflow-hidden', className)}>
      <div aria-hidden className="auth-ambient pointer-events-none absolute inset-0">
        <div className="auth-grid" />
        <div className="auth-spot" style={{ ['--a' as string]: '255 61 127', ['--b' as string]: '255 169 77' }} />
      </div>
      <div aria-hidden className="auth-scrim pointer-events-none absolute inset-0" />
      <div className="relative z-10 mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-[1560px] items-center justify-center px-4 py-10 sm:px-6 lg:px-10 xl:px-14">
        <div className="flex w-full justify-center">{children}</div>
      </div>
    </div>
  );
}
