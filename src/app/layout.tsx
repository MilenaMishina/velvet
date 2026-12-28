import './globals.css';
import './overhaul.css';

import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import { Bricolage_Grotesque, Instrument_Sans, JetBrains_Mono } from 'next/font/google';

import { AmbientFX } from '@/components/AmbientFX';
import { BackgroundStage } from '@/components/BackgroundStage';
import { CompanionChat } from '@/components/chat/CompanionChat';
import { Footer } from '@/components/layout/Footer';
import { MobileBottomNav, Navbar } from '@/components/layout/Navbar';
import { ThemeScript } from '@/components/layout/ThemeScript';
import { Maintenance, MaintenanceBanner } from '@/components/Maintenance';
import { ScrollManager } from '@/components/ScrollManager';
import { verifyAdminToken } from '@/lib/admin';
import { getSettings } from '@/lib/db';
import { publicEnv } from '@/lib/env';

const sans = Instrument_Sans({ subsets: ['latin'], display: 'swap', variable: '--font-sans' });
const display = Bricolage_Grotesque({ subsets: ['latin'], display: 'swap', variable: '--font-display' });
const mono = JetBrains_Mono({ subsets: ['latin'], display: 'swap', variable: '--font-mono' });

export const metadata: Metadata = {
  metadataBase: new URL(publicEnv.siteUrl),
  title: { default: `${publicEnv.siteName} — the after-hours index`, template: `%s · ${publicEnv.siteName}` },
  description: 'Velvet indexes adult video houses — every post, every video, every gallery, refreshed daily.',
  applicationName: publicEnv.siteName,
  robots: { index: true, follow: true },
  other: { rating: 'RTA-5042-1996-1400-1577-RTA' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0a070f',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Settings drive maintenance mode, the theme background and the companion chat.
  // They are cached for a few seconds inside getSettings(); a DB hiccup must never
  // take the whole site down, so failures fall back to "normal site".
  let settings: Record<string, string> = {};
  try { settings = await getSettings(); } catch { /* first boot / DB waking */ }

  const maintenance = settings.maintenance_mode === '1';
  const isAdmin = verifyAdminToken((await cookies()).get('velvet_admin')?.value);

  const bg = {
    type: settings.theme_bg_type || '',
    url: settings.theme_bg_url || '',
    poster: settings.theme_bg_poster || '',
    shader: settings.theme_bg_shader || 'aurora',
    dim: Number(settings.theme_bg_dim || 55),
  };
  const hasBg = Boolean(bg.url) && (bg.type === 'video' || bg.type === 'image');

  return (
    <html lang="en" data-theme="ink" suppressHydrationWarning className={`${sans.variable} ${display.variable} ${mono.variable}`}>
      <head>
        <ThemeScript />
      </head>
      <body>
        {hasBg ? <BackgroundStage bg={bg} /> : null}
        <AmbientFX />
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-control focus:bg-surface-raised focus:px-4 focus:py-2 focus:text-sm">
          Skip to content
        </a>
        <Navbar />
        <ScrollManager />
        {maintenance && isAdmin ? <MaintenanceBanner /> : null}
        {maintenance && !isAdmin ? (
          <main id="main" className="relative z-10 min-h-[70vh] pt-16">
            <Maintenance message={settings.maintenance_message || 'We are polishing the Velvet experience. Back shortly.'} />
          </main>
        ) : (
          <>
            <main id="main" className="relative z-10 min-h-[70vh] pt-16">
              {children}
            </main>
            <Footer />
            <MobileBottomNav />
            <CompanionChat
              enabled={settings.chat_enabled !== '0'}
              name={settings.chat_name || 'Belle'}
              persona={settings.chat_persona || 'belle'}
              greeting={settings.chat_greeting || 'Hey you 😘 Ask me what to watch tonight.'}
            />
          </>
        )}
      </body>
    </html>
  );
}
