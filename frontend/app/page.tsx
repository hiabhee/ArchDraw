import { PRODUCT_DESCRIPTION, PRODUCT_TITLE } from '@/lib/site/brand';
import { DEFAULT_OG_IMAGE } from '@/lib/site/seo';
import type { Metadata } from 'next';
import LiveLanding from '@/components/landing/live/LiveLanding';

export const metadata: Metadata = {
  title: PRODUCT_TITLE,
  description: PRODUCT_DESCRIPTION,
  keywords: [
    'Claude Code',
    'parallel coding agents',
    'Claude Code sessions',
    'live architecture map',
    'codebase map',
    'system architecture diagram',
    'architecture diagram tool',
    'system design diagram',
    'GitHub to diagram',
    'Mermaid diagram',
    'microservices diagram',
    'cloud architecture diagram',
    'AI diagram generator',
    'coding agent architecture tools',
  ],
  alternates: {
    canonical: 'https://archdraw.live/',
  },
  openGraph: {
    type: 'website',
    url: 'https://archdraw.live/',
    title: 'See which coding agent needs your attention.',
    description: PRODUCT_DESCRIPTION,
    siteName: 'ArchDraw',
    images: [{ url: DEFAULT_OG_IMAGE, width: 1200, height: 630, alt: PRODUCT_TITLE }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'See which coding agent needs your attention.',
    description: PRODUCT_DESCRIPTION,
    images: [DEFAULT_OG_IMAGE],
  },
};

export default function LandingPage() {
  return <LiveLanding />;
}
