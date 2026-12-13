import { PRODUCT_DESCRIPTION, PRODUCT_TITLE } from '@/lib/site/brand';
import { DEFAULT_OG_IMAGE } from '@/lib/site/seo';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Blocks, GitBranch, PencilRuler } from 'lucide-react';
import { LandingNav } from '@/components/landing/LandingNav';
import { Footer } from '@/components/landing/Footer';

export const metadata: Metadata = {
  title: { absolute: `About ArchDraw — ${PRODUCT_TITLE}` },
  description: PRODUCT_DESCRIPTION,
  alternates: { canonical: 'https://archdraw.live/about' },
  openGraph: {
    type: 'website', url: 'https://archdraw.live/about', title: 'About ArchDraw',
    description: PRODUCT_DESCRIPTION,
    images: [{ url: DEFAULT_OG_IMAGE, width: 1200, height: 630, alt: 'About ArchDraw' }],
  },
};

const JSON_LD = { '@context': 'https://schema.org', '@graph': [
  { '@type': 'AboutPage', name: 'About ArchDraw', url: 'https://archdraw.live/about', description: PRODUCT_DESCRIPTION },
  { '@type': 'Organization', name: 'ArchDraw', url: 'https://archdraw.live', description: PRODUCT_DESCRIPTION },
] };

const principles = [
  { icon: <GitBranch size={18} />, title: 'Map your repository', body: 'Run npx -y archdraw-live in your project folder. Claude Code or Codex reads the code locally and draws the map.' },
  { icon: <PencilRuler size={18} />, title: 'Keep the diagram editable', body: 'Generation is the beginning, not the handoff. Nodes, edges, groups, labels, and layout remain available on the canvas for your team to refine.' },
  { icon: <Blocks size={18} />, title: 'See who needs you', body: 'Follow sessions across your repository and its worktrees. See which agent is waiting for approval and where it is working.' },
];

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-surface-page text-text-primary">
      <LandingNav />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }} />
      <main className="mx-auto w-full max-w-[1160px] px-6 pb-20 pt-28 sm:px-8">
        <div className="grid gap-12 border-b border-border-default pb-14 lg:grid-cols-[1.1fr_.9fr] lg:items-end">
          <div>
            <p className="mb-4 font-mono text-[10px] font-bold uppercase tracking-[.16em] text-brand-text">About ArchDraw</p>
            <h1 className="max-w-3xl tracking-[-.055em] text-text-primary" style={{ fontFamily: 'var(--font-instrument-serif), Georgia, serif', fontSize: 'clamp(3rem, 6vw, 5.4rem)', lineHeight: 0.9 }}>A live map for your<br />coding agents.</h1>
          </div>
          <p className="max-w-md text-base leading-8 text-text-secondary">{PRODUCT_DESCRIPTION} You can also turn a repository, Mermaid diagram, or system description into an editable architecture diagram.</p>
        </div>

        <section className="grid gap-5 py-14 md:grid-cols-3" aria-label="How ArchDraw is designed">
          {principles.map((principle) => <article key={principle.title} className="rounded-xl border border-border-default bg-surface-card p-6 shadow-[0_12px_30px_rgba(23,39,35,.04)]">
            <span className="mb-8 grid h-10 w-10 place-items-center rounded-lg bg-brand-bg text-brand-text">{principle.icon}</span>
            <h2 className="text-base font-semibold tracking-tight text-text-primary">{principle.title}</h2>
            <p className="mt-3 text-sm leading-6 text-text-secondary">{principle.body}</p>
          </article>)}
        </section>

        <section className="rounded-2xl border border-border-default bg-surface-panel p-7 sm:p-10">
          <p className="font-mono text-[10px] font-bold uppercase tracking-[.16em] text-brand-text">The product</p>
          <h2 className="mt-3 max-w-2xl text-3xl font-semibold tracking-[-.045em] text-text-primary">From generated map to working design surface.</h2>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-text-secondary">ArchDraw combines AI-assisted generation with a React Flow canvas. You can arrange a diagram, change its direction, work with groups and templates, round-trip Mermaid, and share or export the result when it is ready.</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/#start" className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover">Start a live map <ArrowRight size={16} /></Link>
            <Link href="/docs" className="inline-flex items-center gap-2 rounded-lg border border-border-default bg-surface-card px-4 py-2.5 text-sm font-semibold text-text-primary transition-colors hover:bg-surface-panel">Read the documentation</Link>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
