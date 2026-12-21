import type { Metadata, Viewport } from 'next';
import { DM_Sans, Geist_Mono, Space_Grotesk } from 'next/font/google';
import './globals.css';
import { Providers } from './providers';

const body = DM_Sans({ subsets: ['latin'], variable: '--portfolio-body' });
const display = Space_Grotesk({ subsets: ['latin'], variable: '--portfolio-display' });
const geistMono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono' });

// viewport-fit=cover lets the chat fill notched screens; safe-area padding
// in globals.css keeps the composer above the home indicator.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f7f9fe' },
    { media: '(prefers-color-scheme: dark)', color: '#0a1020' },
  ],
};

const defaultSiteUrl = 'http://localhost:3000';

function resolveSiteUrl(raw: string | undefined): URL {
  try {
    return new URL(raw ?? defaultSiteUrl);
  } catch {
    return new URL(defaultSiteUrl);
  }
}

const siteUrl = resolveSiteUrl(process.env.NEXT_PUBLIC_SITE_URL);
const metadataTitle = 'Daniel Trindade — Portfólio interativo';
const metadataDescription =
  'Converse com um portfólio baseado em experiências, projetos e decisões técnicas de Daniel Trindade.';

export const metadata: Metadata = {
  metadataBase: siteUrl,
  title: {
    default: metadataTitle,
    template: '%s | Daniel Trindade',
  },
  description: metadataDescription,
  alternates: {
    canonical: '/',
  },
  openGraph: {
    title: metadataTitle,
    description: metadataDescription,
    siteName: 'Daniel Trindade',
    locale: 'pt_BR',
    alternateLocale: ['en_US'],
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: metadataTitle,
    description: metadataDescription,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      className={`${body.variable} ${geistMono.variable} ${display.variable} h-full antialiased`}
    >
      <body className="min-h-full">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
