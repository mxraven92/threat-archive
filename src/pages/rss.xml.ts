import type { APIRoute } from 'astro';
import { loadPublic } from '../lib/site';
import { listArticles } from '../lib/articles';
import { siteOrigin, escapeXml } from '../lib/format';

export const prerender = false;

export const GET: APIRoute = async ({ url }) => {
  const origin = siteOrigin(url);
  const { db, settings } = await loadPublic();
  const items = db ? (await listArticles(db, { status: 'published', pageSize: 50 })).items : [];

  const itemXml = items
    .map((a) => {
      const link = `${origin}/articles/${a.slug}`;
      return [
        '    <item>',
        `      <title>${escapeXml(a.title)}</title>`,
        `      <link>${escapeXml(link)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(link)}</guid>`,
        `      <pubDate>${new Date(`${a.published_at}T00:00:00Z`).toUTCString()}</pubDate>`,
        `      <category>${escapeXml(a.category)}</category>`,
        `      <description>${escapeXml(`${a.description} (Originally published by ${a.publisher_name}.)`)}</description>`,
        '    </item>',
      ].join('\n');
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(settings.site_name)}</title>
    <link>${escapeXml(origin)}/</link>
    <description>${escapeXml(settings.tagline)}</description>
    <language>en</language>
    <atom:link href="${escapeXml(origin)}/rss.xml" rel="self" type="application/rss+xml" />
${itemXml}
  </channel>
</rss>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8', 'Cache-Control': 'public, max-age=0, s-maxage=600' } });
};
