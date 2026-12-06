import type { APIRoute } from 'astro';
import { publicDb } from '../../lib/site';

export const prerender = false;

/** Counts one view of a redirect page. Only touches the visit counter of a published article. */
export const POST: APIRoute = async ({ request }) => {
  let slug = '';
  try {
    const body = (await request.json()) as { slug?: unknown };
    slug = typeof body.slug === 'string' ? body.slug : '';
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 120) return new Response(null, { status: 400 });

  const db = publicDb();
  if (db) await db.rpc('record_visit', { p_slug: slug });
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
};
