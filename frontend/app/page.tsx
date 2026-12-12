import type { Metadata } from 'next';
import LiveLanding from '@/components/landing/live/LiveLanding';

export const metadata: Metadata = {
  title: 'A live architecture map for Claude Code and Codex',
  description:
    'See Claude Code and Codex sessions on a live architecture map of your codebase. Track where each session is working and which one needs your attention. Start with one command; no ArchDraw account needed.',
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
    canonical: 'https://archdraw.hiabhee.online/',
  },
  openGraph: {
    type: 'website',
    url: 'https://archdraw.hiabhee.online/',
    title: 'See which coding agent needs your attention.',
    description:
      'ArchDraw puts Claude Code and Codex sessions on a live architecture map of your codebase. Start with one command; no ArchDraw account needed.',
    siteName: 'ArchDraw',
    images: [{ url: '/api/og/home', width: 1200, height: 630, alt: 'ArchDraw system architecture diagram tool' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'See which coding agent needs your attention.',
    description:
      'ArchDraw puts Claude Code and Codex sessions on a live architecture map of your codebase. Start with one command; no ArchDraw account needed.',
    images: ['/api/og/home'],
  },
};

export default function LandingPage() {
  return <LiveLanding />;
}
