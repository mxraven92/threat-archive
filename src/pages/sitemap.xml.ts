import type { APIRoute } from 'astro';
import { loadPublic } from '../lib/site';
import { siteOrigin, escapeXml } from '../lib/format';

export const prerender = false;

export const GET: APIRoute = async ({ url }) => {
  const origin = siteOrigin(url);
  const { db } = await loadPublic();
  const entries: { loc: string; lastmod?: string }[] = [
    { loc: `${origin}/` },
    { loc: `${origin}/articles` },
    { loc: `${origin}/about` },
    { loc: `${origin}/contact` },
    { loc: `${origin}/privacy` },
  ];
  if (db) {
    const { data } = await db
      .from('articles')
      .select('slug,updated_at')
      .eq('status', 'published')
      .order('published_at', { ascending: false })
      .limit(5000);
    for (const row of (data ?? []) as { slug: string; updated_at: string }[]) {
      entries.push({ loc: `${origin}/articles/${row.slug}`, lastmod: row.updated_at.slice(0, 10) });
    }
  }
  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    entries
      .map((e) => `  <url><loc>${escapeXml(e.loc)}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ''}</url>`)
      .join('\n') +
    '\n</urlset>\n';
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=0, s-maxage=600' } });
};
