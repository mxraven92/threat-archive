import { isCategory } from './categories';
import { safeExternalUrl } from './url';

export interface ArticleInput {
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
}

export type FieldErrors = Record<string, string>;
export type FormValues = Record<string, string>;

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function slugify(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120)
    .replace(/-+$/g, '');
}

export function parseTags(text: string): string[] {
  const seen = new Set<string>();
  for (const part of text.split(',')) {
    const tag = slugify(part).slice(0, 40);
    if (tag) seen.add(tag);
  }
  return [...seen];
}

function str(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === 'string' ? v.trim() : '';
}

function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(value);
}

/** Validates an editor submission. Never trust the browser: this runs on the server. */
export function validateArticleForm(
  form: FormData,
): { ok: true; value: ArticleInput } | { ok: false; errors: FieldErrors; values: FormValues } {
  const errors: FieldErrors = {};
  const raw: FormValues = {
    title: str(form, 'title'),
    slug: str(form, 'slug'),
    description: str(form, 'description'),
    category: str(form, 'category'),
    tags: str(form, 'tags'),
    original_url: str(form, 'original_url'),
    publisher_name: str(form, 'publisher_name'),
    author_name: str(form, 'author_name'),
    cover_image: str(form, 'cover_image'),
    published_at: str(form, 'published_at'),
    redirect_delay: str(form, 'redirect_delay'),
    status: str(form, 'status'),
    featured: form.get('featured') === 'on' ? 'on' : '',
  };
  const get = (k: string): string => raw[k] ?? '';

  if (get('title').length < 3 || get('title').length > 200) errors.title = 'Enter a title of 3 to 200 characters.';

  const slug = get('slug') || slugify(get('title'));
  if (!SLUG_RE.test(slug) || slug.length < 3 || slug.length > 120)
    errors.slug = 'Use 3 to 120 characters: lowercase letters, numbers and single hyphens.';

  if (get('description').length < 10 || get('description').length > 500)
    errors.description = 'Enter a description of 10 to 500 characters.';

  if (!isCategory(get('category'))) errors.category = 'Choose a category from the list.';

  const tags = parseTags(get('tags'));
  if (tags.length > 12) errors.tags = 'Use at most 12 tags.';

  const originalUrl = safeExternalUrl(get('original_url'));
  if (!originalUrl) errors.original_url = 'Enter a full http:// or https:// address without credentials.';

  if (get('publisher_name').length < 2 || get('publisher_name').length > 120)
    errors.publisher_name = 'Enter the original publisher, 2 to 120 characters.';

  if (get('author_name') && (get('author_name').length < 2 || get('author_name').length > 120))
    errors.author_name = 'Author names are 2 to 120 characters. Leave the field empty to omit it.';

  let cover: string | null = null;
  if (get('cover_image')) {
    cover = safeExternalUrl(get('cover_image'), { httpsOnly: true });
    if (!cover) errors.cover_image = 'Cover images must be a full https:// address. Leave the field empty to omit it.';
  }

  if (!isRealDate(get('published_at'))) errors.published_at = 'Enter the original publication date as YYYY-MM-DD.';

  const delay = Number(get('redirect_delay'));
  if (get('redirect_delay') === '' || !Number.isInteger(delay) || delay < 1 || delay > 30)
    errors.redirect_delay = 'Enter a whole number of seconds from 1 to 30.';

  if (get('status') !== 'draft' && get('status') !== 'published') errors.status = 'Choose draft or published.';

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors, values: { ...raw, slug } };
  }

  return {
    ok: true,
    value: {
      title: get('title'),
      slug,
      description: get('description'),
      category: get('category'),
      tags,
      original_url: originalUrl as string,
      publisher_name: get('publisher_name'),
      author_name: get('author_name') || null,
      cover_image: cover,
      published_at: get('published_at'),
      redirect_delay: delay,
      status: get('status') as 'draft' | 'published',
      featured: get('featured') === 'on',
    },
  };
}

export interface SettingsInput {
  site_name: string;
  tagline: string;
  about_text: string;
  contact_email: string | null;
  default_redirect_delay: number;
}

export function validateSettingsForm(
  form: FormData,
): { ok: true; value: SettingsInput } | { ok: false; errors: FieldErrors; values: FormValues } {
  const errors: FieldErrors = {};
  const v: FormValues = {
    site_name: str(form, 'site_name'),
    tagline: str(form, 'tagline'),
    about_text: str(form, 'about_text'),
    contact_email: str(form, 'contact_email'),
    default_redirect_delay: str(form, 'default_redirect_delay'),
  };
  const get = (k: string): string => v[k] ?? '';
  if (get('site_name').length < 2 || get('site_name').length > 80) errors.site_name = 'Enter a name of 2 to 80 characters.';
  if (get('tagline').length < 2 || get('tagline').length > 240) errors.tagline = 'Enter a description of 2 to 240 characters.';
  if (get('about_text').length < 2 || get('about_text').length > 5000) errors.about_text = 'Enter about text of 2 to 5000 characters.';
  if (get('contact_email') && (get('contact_email').length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(get('contact_email'))))
    errors.contact_email = 'Enter a valid email address. Leave the field empty to hide it.';
  const delay = Number(get('default_redirect_delay'));
  if (get('default_redirect_delay') === '' || !Number.isInteger(delay) || delay < 1 || delay > 30)
    errors.default_redirect_delay = 'Enter a whole number of seconds from 1 to 30.';
  if (Object.keys(errors).length > 0) return { ok: false, errors, values: v };
  return {
    ok: true,
    value: {
      site_name: get('site_name'),
      tagline: get('tagline'),
      about_text: get('about_text'),
      contact_email: get('contact_email') || null,
      default_redirect_delay: delay,
    },
  };
}
