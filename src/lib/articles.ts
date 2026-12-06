import type { SupabaseClient } from '@supabase/supabase-js';
import type { ArticleInput } from './validation';

export interface Article {
  id: string;
  title: string;
  slug: string;
  description: string;
  category: string;
  tags: string[];
  original_url: string;
  publisher_name: string;
  author_name: string | null;
  cover_image: string | null;
  published_at: string;
  redirect_delay: number;
  status: 'draft' | 'published';
  featured: boolean;
  created_at: string;
  updated_at: string;
}

/** Columns readable by anonymous visitors (see migration grants). */
export const PUBLIC_COLUMNS =
  'id,title,slug,description,category,tags,original_url,publisher_name,author_name,cover_image,published_at,redirect_delay,status,featured,created_at,updated_at';

export const PAGE_SIZE = 12;

export interface ListOptions {
  q?: string | undefined;
  category?: string | undefined;
  tag?: string | undefined;
  sort?: 'newest' | 'oldest' | undefined;
  page?: number | undefined;
  pageSize?: number | undefined;
  status?: 'draft' | 'published' | undefined;
  featured?: boolean | undefined;
}

/** Removes characters that carry meaning in PostgREST filters and LIKE patterns. */
export function cleanSearch(q: string): string {
  return q.replace(/[,()%*_\\"'.:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
}

export async function listArticles(
  db: SupabaseClient,
  opts: ListOptions = {},
): Promise<{ items: Article[]; total: number; page: number; pages: number; error: string | null }> {
  const pageSize = opts.pageSize ?? PAGE_SIZE;
  const page = Math.max(1, Math.floor(opts.page ?? 1));
  let query = db.from('articles').select(PUBLIC_COLUMNS, { count: 'exact' });

  if (opts.status) query = query.eq('status', opts.status);
  if (opts.category) query = query.eq('category', opts.category);
  if (opts.tag) query = query.contains('tags', [opts.tag]);
  if (opts.featured) query = query.eq('featured', true);

  const q = opts.q ? cleanSearch(opts.q) : '';
  if (q) {
    const tagGuess = q.toLowerCase().replace(/\s+/g, '-');
    query = query.or(`title.ilike.%${q}%,description.ilike.%${q}%,tags.cs.{${tagGuess}}`);
  }

  const ascending = opts.sort === 'oldest';
  query = query
    .order('published_at', { ascending })
    .order('created_at', { ascending })
    .range((page - 1) * pageSize, page * pageSize - 1);

  const { data, count, error } = await query;
  if (error) return { items: [], total: 0, page, pages: 1, error: error.message };
  const total = count ?? 0;
  return {
    items: (data ?? []) as unknown as Article[],
    total,
    page,
    pages: Math.max(1, Math.ceil(total / pageSize)),
    error: null,
  };
}

export async function getArticleBySlug(db: SupabaseClient, slug: string): Promise<Article | null> {
  const { data } = await db.from('articles').select(PUBLIC_COLUMNS).eq('slug', slug).maybeSingle();
  return (data as unknown as Article | null) ?? null;
}

export async function getArticleById(db: SupabaseClient, id: string): Promise<Article | null> {
  const { data } = await db.from('articles').select(PUBLIC_COLUMNS).eq('id', id).maybeSingle();
  return (data as unknown as Article | null) ?? null;
}

/** Distinct tags across published articles, most used first. */
export async function listTags(db: SupabaseClient, limit = 24): Promise<{ tag: string; count: number }[]> {
  const { data } = await db.from('articles').select('tags').eq('status', 'published');
  const counts = new Map<string, number>();
  for (const row of (data ?? []) as { tags: string[] }[]) {
    for (const t of row.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
    .slice(0, limit);
}

export async function categoryCounts(db: SupabaseClient): Promise<Map<string, number>> {
  const { data } = await db.from('articles').select('category').eq('status', 'published');
  const counts = new Map<string, number>();
  for (const row of (data ?? []) as { category: string }[]) {
    counts.set(row.category, (counts.get(row.category) ?? 0) + 1);
  }
  return counts;
}

export type WriteResult = { ok: true; id: string } | { ok: false; error: string; field?: string };

function mapWriteError(error: { code?: string; message: string }): WriteResult {
  if (error.code === '23505') return { ok: false, field: 'slug', error: 'That slug is already used by another article.' };
  if (error.code === '42501') return { ok: false, error: 'You are not authorised to change articles.' };
  if (error.code === '23514') return { ok: false, error: 'The database rejected one of the values. Check each field and try again.' };
  return { ok: false, error: 'The article could not be saved. Try again.' };
}

export async function createArticle(db: SupabaseClient, input: ArticleInput): Promise<WriteResult> {
  const { data, error } = await db.from('articles').insert(input).select('id').single();
  if (error || !data) return mapWriteError(error ?? { message: 'no row' });
  return { ok: true, id: (data as { id: string }).id };
}

export async function updateArticle(db: SupabaseClient, id: string, input: ArticleInput): Promise<WriteResult> {
  const { data, error } = await db.from('articles').update(input).eq('id', id).select('id');
  if (error) return mapWriteError(error);
  if (!data || data.length === 0) return { ok: false, error: 'The article was not found, or you are not authorised to change it.' };
  return { ok: true, id };
}

export async function setStatus(db: SupabaseClient, id: string, status: 'draft' | 'published'): Promise<boolean> {
  const { data, error } = await db.from('articles').update({ status }).eq('id', id).select('id');
  return !error && (data?.length ?? 0) > 0;
}

export async function deleteArticle(db: SupabaseClient, id: string): Promise<boolean> {
  const { data, error } = await db.from('articles').delete().eq('id', id).select('id');
  return !error && (data?.length ?? 0) > 0;
}

export async function adminStats(
  db: SupabaseClient,
): Promise<{ total: number; published: number; drafts: number; visits: number } | null> {
  const { data, error } = await db.rpc('admin_stats');
  const row = Array.isArray(data) ? data[0] : data;
  if (error || !row) return null;
  return {
    total: Number(row.total),
    published: Number(row.published),
    drafts: Number(row.drafts),
    visits: Number(row.visits),
  };
}

export const isUuid = (v: string): boolean =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
