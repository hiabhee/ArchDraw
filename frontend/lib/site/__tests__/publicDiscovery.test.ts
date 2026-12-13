import { describe, expect, it } from 'vitest';
import robots from '@/app/robots';
import sitemap from '@/app/sitemap';
import manifest from '@/app/manifest';
import { GET as brief } from '@/app/llms.txt/route';
import { GET as full } from '@/app/llms-full.txt/route';
import { GET as docs } from '@/app/docs/sitemap.md/route';
import { GET as taxonomy } from '@/app/docs/taxonomy.json/route';
import { PRODUCT_DESCRIPTION, PRODUCT_TITLE } from '../brand';
import { CORE_PAGES } from '../discovery';
import { OPENAPI_SPEC } from '../openapiSpec';

describe('public discovery', () => {
  it('advertises the canonical sitemap and only canonical pages', () => {
    const origin = 'https://archdraw.live';
    expect(robots()).toMatchObject({ host: origin, sitemap: origin + '/sitemap.xml' });
    const entries = sitemap();
    expect(entries.some(({ url }) => new URL(url).pathname === '/')).toBe(true);
    for (const entry of entries) expect(new URL(entry.url).origin).toBe(origin);
  });

  it('uses the live map description in public product summaries', async () => {
    expect(PRODUCT_TITLE).toMatch(/live architecture map for Claude Code and Codex/i);
    expect(manifest().description).toBe(PRODUCT_DESCRIPTION);
    expect(CORE_PAGES.find(page => page.title === 'Home')?.summary).toBe(PRODUCT_DESCRIPTION);
    expect(OPENAPI_SPEC.info.description).toContain(PRODUCT_DESCRIPTION);
    for (const get of [brief, full, docs, taxonomy]) {
      const body = await get().text();
      expect(body).toContain(PRODUCT_DESCRIPTION);
      expect(body).not.toContain('archdraw.hiabhee.online');
    }
  });
});
