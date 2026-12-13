import { SITE_URL } from '@/lib/site/discovery';
import type { MetadataRoute } from 'next';
import { TUTORIALS } from '@/data/tutorials';
import { blogs } from '@/data/blogs';
import { allTemplateSlugs } from '@/lib/site/templateCatalog';
import { GLOSSARY } from '@/data/glossary/terms';
import { ALTERNATIVES } from '@/data/alternatives';

// Sitemap: canonical URLs only. `/learn/*` route does not exist — removed 2026-09-02 (was doubling sitemap size + 404s in Search Console).
// Omit lastModified for pages without a reliable content revision date.

export default function sitemap(): MetadataRoute.Sitemap {
  const base = SITE_URL;

  const tutorialEntries: MetadataRoute.Sitemap = TUTORIALS.map((t) => ({
    url: `${base}/tutorials/${t.id}`,
    changeFrequency: 'monthly',
    priority: 0.9,
  }));

  const blogEntries: MetadataRoute.Sitemap = blogs.map((b) => ({
    url: `${base}/blogs/${b.slug}`,
    changeFrequency: 'monthly',
    priority: 0.8,
  }));

  const templateEntries: MetadataRoute.Sitemap = allTemplateSlugs().map((slug) => ({
    url: `${base}/templates/${slug}`,
    changeFrequency: 'monthly',
    priority: 0.8,
  }));

  const glossaryEntries: MetadataRoute.Sitemap = GLOSSARY.map((t) => ({
    url: `${base}/system-design/${t.slug}`,
    changeFrequency: 'monthly',
    priority: 0.7,
  }));

  return [
    { url: base, changeFrequency: 'weekly', priority: 1 },
    { url: `${base}/docs`, changeFrequency: 'monthly', priority: 0.85 },
    { url: `${base}/docs/connect-agents`, changeFrequency: 'monthly', priority: 0.85 },
    { url: `${base}/blogs`, changeFrequency: 'weekly', priority: 0.85 },
    { url: `${base}/pricing`, changeFrequency: 'monthly', priority: 0.85 },
    { url: `${base}/faq`, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${base}/about`, changeFrequency: 'yearly', priority: 0.6 },
    { url: `${base}/contact`, changeFrequency: 'yearly', priority: 0.5 },
    { url: `${base}/mcp`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${base}/agent-skill`, changeFrequency: 'monthly', priority: 0.85 },
    { url: `${base}/repo-diagram`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${base}/tutorials`, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${base}/templates`, changeFrequency: 'monthly', priority: 0.9 },
    { url: `${base}/privacy`, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${base}/terms`, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${base}/system-design`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${base}/free-architecture-diagram-generator`, changeFrequency: 'monthly', priority: 0.9 },
    { url: `${base}/free-diagram-generator`, changeFrequency: 'monthly', priority: 0.9 },
    { url: `${base}/system-design-calculator`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${base}/alternatives`, changeFrequency: 'monthly', priority: 0.6 },
    ...ALTERNATIVES.map((a) => ({ url: `${base}/alternatives/${a.slug}`, changeFrequency: 'monthly' as const, priority: 0.6 })),
    ...templateEntries,
    ...glossaryEntries,
    ...blogEntries,
    ...tutorialEntries,
  ];
}
