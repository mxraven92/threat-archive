import type { APIRoute } from 'astro';
import { siteOrigin } from '../lib/format';

export const prerender = false;

export const GET: APIRoute = ({ url }) => {
  const body = ['User-agent: *', 'Disallow: /admin', 'Disallow: /api/', '', `Sitemap: ${siteOrigin(url)}/sitemap.xml`, ''].join('\n');
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
