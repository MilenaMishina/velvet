/**
 * Theme background — an admin-picked video or photo playing as a fixed backdrop
 * behind the whole scrollable site. The content scrolls over it; the backdrop
 * stays put and keeps playing. A shader (CSS filter + gradient overlay) and a
 * darkness knob (0-90) tune how present it is.
 *
 * Rendered server-side from settings so there is no flash; it is `position: fixed`
 * with `z-index: -1`, so nothing in the page flow covers it.
 */
export interface BgSettings {
  type: string;
  url: string;
  poster: string;
  shader: string;
  dim: number;
}

export function BackgroundStage({ bg }: { bg: BgSettings }) {
  if (!bg.url || (bg.type !== 'video' && bg.type !== 'image')) return null;
  const shader = ['aurora', 'noir', 'ember'].includes(bg.shader) ? bg.shader : 'aurora';
  const dim = Math.max(0, Math.min(92, Number.isFinite(bg.dim) ? bg.dim : 55)) / 100;
  return (
    <div aria-hidden className={`bg-stage shader-${shader}`} style={{ ['--bg-dim' as string]: String(dim) }}>
      {bg.type === 'video' ? (
        <video
          src={bg.url}
          poster={bg.poster || undefined}
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          // Keep the video as a background layer only.
          className="absolute inset-0 size-full object-cover"
        />
      ) : (
        <img src={bg.url} alt="" className="absolute inset-0 size-full object-cover" />
      )}
      {/* dim + readability scrim (shader ::after comes from globals.css) */}
      <div className="absolute inset-0" style={{ background: `hsl(268 38% 4% / ${dim})` }} />
      <div className="absolute inset-0 bg-gradient-to-b from-background/30 via-background/55 to-background/85" />
    </div>
  );
}
