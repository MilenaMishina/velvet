import { cn } from '@/lib/utils';

/**
 * Velvet Kisses — the in-app currency mark. A glossy pair of lips in the Velvet
 * rose → coral → champagne gradient. Pure SVG so it stays sharp at any size.
 */
export function KissIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" className={cn('inline-block shrink-0 drop-shadow-[0_0_8px_rgba(255,61,127,0.55)]', className)}>
      <defs>
        <linearGradient id="kiss-upper" x1="8" y1="11" x2="56" y2="30" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FF8AB5" />
          <stop offset="0.45" stopColor="#FF3D7F" />
          <stop offset="1" stopColor="#FF6A4D" />
        </linearGradient>
        <linearGradient id="kiss-lower" x1="10" y1="29" x2="54" y2="57" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FF3D7F" />
          <stop offset="0.6" stopColor="#D8175A" />
          <stop offset="1" stopColor="#FFA94D" />
        </linearGradient>
        <radialGradient id="kiss-gloss" cx="0.35" cy="0.3" r="0.65">
          <stop stopColor="#FFFFFF" stopOpacity="0.9" />
          <stop offset="0.55" stopColor="#FFFFFF" stopOpacity="0.22" />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* upper lip with cupid's bow */}
      <path d="M32 22.4C26.4 11.4 12.7 10.9 5.4 23.4c7.7 3.4 17.1 5 26.6 4.3 9.5.7 18.9-.9 26.6-4.3C51.3 10.9 37.6 11.4 32 22.4Z" fill="url(#kiss-upper)" />
      {/* full lower lip */}
      <path d="M7.1 29.3C14.4 33 23 35.1 32 35.1s17.6-2.1 24.9-5.8C51.3 45.7 42.5 55.6 32 55.6S12.7 45.7 7.1 29.3Z" fill="url(#kiss-lower)" />
      {/* soft gloss on the lower lip */}
      <ellipse cx="24" cy="43.4" rx="10" ry="4.1" transform="rotate(-12 24 43.4)" fill="url(#kiss-gloss)" />
      {/* lip line */}
      <path d="M8 26.3C16.4 28.9 24.2 30.1 32 30.1s15.6-1.2 24-3.8" stroke="#2A0614" strokeOpacity="0.35" strokeWidth="1.6" strokeLinecap="round" />
      {/* tiny sparkle */}
      <path d="M49.5 9.5l1.1 2.9 2.9 1.1-2.9 1.1-1.1 2.9-1.1-2.9-2.9-1.1 2.9-1.1L49.5 9.5Z" fill="#FFD9A0" fillOpacity="0.9" />
    </svg>
  );
}
