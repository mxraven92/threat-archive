import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * Applies the real migration to an in-memory Postgres and exercises the RLS policies
 * as the anon and authenticated roles, with Supabase-style auth.uid() claims.
 */
const ADMIN = '00000000-0000-0000-0000-0000000000aa';
const USER = '00000000-0000-0000-0000-0000000000bb';

let db: PGlite;

async function as<T = Record<string, unknown>>(role: 'anon' | 'authenticated' | 'postgres', uid: string | null, sql: string): Promise<{ rows: T[]; error?: { code?: string; message: string } }> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false);`);
  if (role !== 'postgres') await db.exec(`set role ${role};`);
  try {
    const res = await db.query<T>(sql);
    return { rows: res.rows };
  } catch (e) {
    return { rows: [], error: e as { code?: string; message: string } };
  } finally {
    await db.exec('reset role;');
  }
}

const insertSql = (slug: string, status = 'published', url = 'https://example.com/a') =>
  `insert into public.articles (title, slug, description, category, original_url, publisher_name, published_at, status)
   values ('Title ${slug}', '${slug}', 'A description long enough.', 'research', '${url}', 'Example', '2026-01-01', '${status}') returning id`;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    grant usage on schema public to anon, authenticated;
    insert into auth.users values ('${ADMIN}'), ('${USER}');
  `);
  await db.exec(readFileSync(new URL('../supabase/migrations/0001_init.sql', import.meta.url), 'utf8'));
  await db.exec(`insert into public.admin_users (user_id) values ('${ADMIN}');`);
  await as('postgres', null, insertSql('published-one'));
  await as('postgres', null, insertSql('draft-one', 'draft'));
});

describe('articles: reads', () => {
  it('anon sees published rows only', async () => {
    const r = await as('anon', null, 'select slug from public.articles order by slug');
    expect(r.rows.map((x) => (x as { slug: string }).slug)).toEqual(['published-one']);
  });
  it('anon cannot read created_by or visit_count', async () => {
    expect((await as('anon', null, 'select created_by from public.articles')).error?.code).toBe('42501');
    expect((await as('anon', null, 'select visit_count from public.articles')).error?.code).toBe('42501');
    expect((await as('anon', null, 'select * from public.articles')).error?.code).toBe('42501');
  });
  it('a signed-in non-admin still sees published rows only', async () => {
    const r = await as('authenticated', USER, 'select slug from public.articles');
    expect(r.rows).toHaveLength(1);
  });
  it('an admin sees drafts too', async () => {
    const r = await as('authenticated', ADMIN, 'select slug from public.articles');
    expect(r.rows).toHaveLength(2);
  });
});

describe('articles: writes', () => {
  it('anon cannot insert, update or delete', async () => {
    expect((await as('anon', null, insertSql('x-anon'))).error?.code).toBe('42501');
    expect((await as('anon', null, "update public.articles set title = 'hacked'")).error?.code).toBe('42501');
    expect((await as('anon', null, 'delete from public.articles')).error?.code).toBe('42501');
  });
  it('a non-admin user cannot insert', async () => {
    const r = await as('authenticated', USER, insertSql('x-user'));
    expect(r.error?.code).toBe('42501');
  });
  it('a non-admin user updates and deletes zero rows', async () => {
    const u = await as('authenticated', USER, "update public.articles set title = 'hacked' returning id");
    expect(u.rows).toHaveLength(0);
    const d = await as('authenticated', USER, 'delete from public.articles returning id');
    expect(d.rows).toHaveLength(0);
    const check = await as('postgres', null, "select count(*)::int as n from public.articles where title = 'hacked'");
    expect((check.rows[0] as { n: number }).n).toBe(0);
  });
  it('an admin can insert, update and delete; created_by is set', async () => {
    const ins = await as<{ id: string }>('authenticated', ADMIN, insertSql('admin-made'));
    expect(ins.error).toBeUndefined();
    const id = ins.rows[0]?.id;
    const cb = await as('postgres', null, `select created_by from public.articles where id = '${id}'`);
    expect((cb.rows[0] as { created_by: string }).created_by).toBe(ADMIN);
    const upd = await as('authenticated', ADMIN, `update public.articles set title = 'Renamed title' where id = '${id}' returning id`);
    expect(upd.rows).toHaveLength(1);
    const del = await as('authenticated', ADMIN, `delete from public.articles where id = '${id}' returning id`);
    expect(del.rows).toHaveLength(1);
  });
  it('rejects duplicate slugs', async () => {
    const r = await as('authenticated', ADMIN, insertSql('published-one'));
    expect(r.error?.code).toBe('23505');
  });
});

describe('articles: constraints', () => {
  it.each([
    ['javascript:alert(1)'],
    ['data:text/html,x'],
    ['ftp://example.com/x'],
    ['https://user:pw@example.com/'],
    ['https://exa mple.com/'],
  ])('rejects original_url %s', async (url) => {
    const r = await as('authenticated', ADMIN, insertSql('bad-url', 'draft', url));
    expect(r.error?.code).toBe('23514');
  });
  it('rejects http cover images and out-of-range delays', async () => {
    const cover = await as('authenticated', ADMIN, "update public.articles set cover_image = 'http://example.com/i.png' where slug = 'published-one'");
    expect(cover.error?.code).toBe('23514');
    const delay = await as('authenticated', ADMIN, "update public.articles set redirect_delay = 0 where slug = 'published-one'");
    expect(delay.error?.code).toBe('23514');
  });
  it('rejects malformed slugs and unknown status', async () => {
    expect((await as('authenticated', ADMIN, insertSql('Bad_Slug'))).error?.code).toBe('23514');
    expect((await as('authenticated', ADMIN, insertSql('ok-slug', 'archived'))).error?.code).toBe('23514');
  });
});

describe('visit counter and stats', () => {
  it('anon can record a visit on a published article, not on a draft', async () => {
    await as('anon', null, "select public.record_visit('published-one')");
    await as('anon', null, "select public.record_visit('draft-one')");
    const r = await as('postgres', null, "select slug, visit_count from public.articles where slug in ('published-one','draft-one') order by slug");
    expect(r.rows).toEqual([
      { slug: 'draft-one', visit_count: 0 },
      { slug: 'published-one', visit_count: 1 },
    ]);
  });
  it('an admin cannot set visit_count directly', async () => {
    await as('authenticated', ADMIN, "update public.articles set visit_count = 9999 where slug = 'published-one'");
    const r = await as('postgres', null, "select visit_count from public.articles where slug = 'published-one'");
    expect((r.rows[0] as { visit_count: number }).visit_count).toBe(1);
  });
  it('admin_stats returns figures to admins and nothing to others', async () => {
    const admin = await as('authenticated', ADMIN, 'select * from public.admin_stats()');
    expect(admin.rows).toHaveLength(1);
    expect(admin.rows[0]).toMatchObject({ published: 1, drafts: 1, visits: 1 });
    const user = await as('authenticated', USER, 'select * from public.admin_stats()');
    expect(user.rows[0]).toMatchObject({ total: 0, visits: 0 });
    expect((await as('anon', null, 'select * from public.admin_stats()')).error?.code).toBe('42501');
  });
});

describe('admin_users and settings', () => {
  it('nobody can grant themselves admin', async () => {
    expect((await as('authenticated', USER, `insert into public.admin_users (user_id) values ('${USER}')`)).error?.code).toBe('42501');
    expect((await as('anon', null, `insert into public.admin_users (user_id) values ('${USER}')`)).error?.code).toBe('42501');
  });
  it('a user reads only their own admin row', async () => {
    expect((await as('authenticated', ADMIN, 'select * from public.admin_users')).rows).toHaveLength(1);
    expect((await as('authenticated', USER, 'select * from public.admin_users')).rows).toHaveLength(0);
    expect((await as('anon', null, 'select * from public.admin_users')).error?.code).toBe('42501');
  });
  it('is_admin reflects the table', async () => {
    expect((await as('authenticated', ADMIN, 'select public.is_admin() as v')).rows[0]).toEqual({ v: true });
    expect((await as('authenticated', USER, 'select public.is_admin() as v')).rows[0]).toEqual({ v: false });
    expect((await as('anon', null, 'select public.is_admin() as v')).rows[0]).toEqual({ v: false });
  });
  it('settings are public to read and admin-only to write', async () => {
    expect((await as('anon', null, 'select site_name from public.site_settings')).rows).toHaveLength(1);
    expect((await as('anon', null, "update public.site_settings set site_name = 'x1'")).error?.code).toBe('42501');
    const u = await as('authenticated', USER, "update public.site_settings set site_name = 'Hacked' returning id");
    expect(u.rows).toHaveLength(0);
    const a = await as('authenticated', ADMIN, "update public.site_settings set site_name = 'My Archive' returning id");
    expect(a.rows).toHaveLength(1);
  });
});
