import { describe, expect, it } from 'vitest';
import { safeExternalUrl, displayHost } from '../src/lib/url';
import { slugify, parseTags, validateArticleForm } from '../src/lib/validation';

describe('safeExternalUrl', () => {
  it('accepts http and https', () => {
    expect(safeExternalUrl('https://example.com/report?id=1#top')).toBe('https://example.com/report?id=1#top');
    expect(safeExternalUrl('http://example.com/a')).toBe('http://example.com/a');
  });

  it.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    ' javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    'ftp://example.com/x',
    '//evil.example.com/x',
    '/relative/path',
    'https://user:pass@example.com/',
    'https://example.com\\@evil.com',
    'https://exa mple.com/',
    'https://example.com/\nSet-Cookie: x=1',
    'https://localhost/',
    '',
    'not a url',
  ])('rejects %j', (input) => {
    expect(safeExternalUrl(input)).toBeNull();
  });

  it('rejects non-strings and overlong values', () => {
    expect(safeExternalUrl(undefined)).toBeNull();
    expect(safeExternalUrl(42)).toBeNull();
    expect(safeExternalUrl('https://example.com/' + 'a'.repeat(2100))).toBeNull();
  });

  it('can require https', () => {
    expect(safeExternalUrl('http://example.com/i.png', { httpsOnly: true })).toBeNull();
    expect(safeExternalUrl('https://example.com/i.png', { httpsOnly: true })).not.toBeNull();
  });

  it('shows the destination host', () => {
    expect(displayHost('https://www.example.com/a')).toBe('example.com');
  });
});

describe('slug and tags', () => {
  it('slugifies', () => {
    expect(slugify('  Éclat: APT29 — New Loader!  ')).toBe('eclat-apt29-new-loader');
  });
  it('normalises, deduplicates tags', () => {
    expect(parseTags('Ransomware, ransomware, Cobalt Strike,, ')).toEqual(['ransomware', 'cobalt-strike']);
  });
});

function form(over: Record<string, string> = {}): FormData {
  const f = new FormData();
  const base: Record<string, string> = {
    title: 'A sample report title',
    slug: '',
    description: 'A short description of the report.',
    category: 'research',
    tags: 'one, two',
    original_url: 'https://example.com/report',
    publisher_name: 'Example Labs',
    author_name: '',
    cover_image: '',
    published_at: '2026-01-31',
    redirect_delay: '3',
    status: 'draft',
    ...over,
  };
  for (const [k, v] of Object.entries(base)) f.set(k, v);
  return f;
}

describe('validateArticleForm', () => {
  it('accepts a valid submission and generates the slug', () => {
    const r = validateArticleForm(form());
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.slug).toBe('a-sample-report-title');
  });
  it('rejects unsafe destination URLs', () => {
    const r = validateArticleForm(form({ original_url: 'javascript:alert(1)' }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.original_url).toBeDefined();
  });
  it('rejects bad dates, delays, categories and status', () => {
    for (const over of [
      { published_at: '2026-02-30' },
      { redirect_delay: '0' },
      { redirect_delay: '-1' },
      { redirect_delay: '3.5' },
      { category: 'nope' },
      { status: 'archived' },
      { cover_image: 'http://example.com/a.png' },
    ]) {
      expect(validateArticleForm(form(over)).ok).toBe(false);
    }
  });
});
