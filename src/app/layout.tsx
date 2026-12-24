import './globals.css';

import type { Metadata, Viewport } from 'next';
import { Bricolage_Grotesque, Instrument_Sans, JetBrains_Mono } from 'next/font/google';

import { Footer } from '@/components/layout/Footer';
import { MobileBottomNav, Navbar } from '@/components/layout/Navbar';
import { ThemeScript } from '@/components/layout/ThemeScript';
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

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="ink" suppressHydrationWarning className={`${sans.variable} ${display.variable} ${mono.variable}`}>
      <head>
        <ThemeScript />
      </head>
      <body>
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-control focus:bg-surface-raised focus:px-4 focus:py-2 focus:text-sm">
          Skip to content
        </a>
        <Navbar />
        <main id="main" className="min-h-[70vh] pt-16">
          {children}
        </main>
        <Footer />
        <MobileBottomNav />
      </body>
    </html>
  );
}
