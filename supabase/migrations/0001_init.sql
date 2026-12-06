-- Threat research archive: schema, constraints, indexes, RLS.
-- Run in the Supabase SQL editor or with `supabase db push`.

-- ---------------------------------------------------------------------------
-- Administrators. Rows are added only by the project owner via SQL
-- (see README). No API role can insert, update or delete here.
-- ---------------------------------------------------------------------------
create table public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.admin_users enable row level security;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admin_users where user_id = (select auth.uid()));
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

create policy "admins read own admin row"
  on public.admin_users for select to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.admin_users from anon, authenticated;
grant select on public.admin_users to authenticated;

-- ---------------------------------------------------------------------------
-- Articles: metadata only. The original publication stays the canonical source.
-- ---------------------------------------------------------------------------
create table public.articles (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text not null,
  description text not null,
  category text not null,
  tags text[] not null default '{}',
  original_url text not null,
  publisher_name text not null,
  author_name text,
  cover_image text,
  published_at date not null,
  redirect_delay smallint not null default 3,
  status text not null default 'draft',
  featured boolean not null default false,
  visit_count bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),

  constraint articles_slug_key unique (slug),
  constraint articles_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 120),
  constraint articles_title_len check (char_length(title) between 3 and 200),
  constraint articles_description_len check (char_length(description) between 10 and 500),
  constraint articles_category_format check (category ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(category) <= 60),
  constraint articles_tags_limit check (cardinality(tags) <= 12),
  constraint articles_publisher_len check (char_length(publisher_name) between 2 and 120),
  constraint articles_author_len check (author_name is null or char_length(author_name) between 2 and 120),
  -- http(s) only, no whitespace, no embedded credentials.
  constraint articles_original_url_safe check (
    char_length(original_url) <= 2048
    and original_url ~* '^https?://[^\s/@?#]+([/?#][^\s]*)?$'
  ),
  constraint articles_cover_image_safe check (
    cover_image is null or (
      char_length(cover_image) <= 2048
      and cover_image ~* '^https://[^\s/@?#]+([/?#][^\s]*)?$'
    )
  ),
  constraint articles_redirect_delay_range check (redirect_delay between 1 and 30),
  constraint articles_status_values check (status in ('draft', 'published'))
);

create index articles_status_published_at_idx on public.articles (status, published_at desc);
create index articles_category_idx on public.articles (category);
create index articles_tags_gin_idx on public.articles using gin (tags);
create index articles_featured_idx on public.articles (featured) where featured and status = 'published';

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger articles_set_updated_at
  before update on public.articles
  for each row execute function public.set_updated_at();

-- visit_count is only changed through record_visit(); block direct edits.
create or replace function public.protect_visit_count()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.visit_count = 0;
  elsif new.visit_count is distinct from old.visit_count and current_user <> 'postgres' then
    new.visit_count = old.visit_count;
  end if;
  return new;
end;
$$;

create trigger articles_protect_visit_count
  before insert or update on public.articles
  for each row execute function public.protect_visit_count();

alter table public.articles enable row level security;

-- Visitors: published rows only.
create policy "public reads published articles"
  on public.articles for select to anon, authenticated
  using (status = 'published');

-- Administrators: everything, authorised by the admin_users table.
create policy "admins read all articles"
  on public.articles for select to authenticated
  using (public.is_admin());

create policy "admins insert articles"
  on public.articles for insert to authenticated
  with check (public.is_admin());

create policy "admins update articles"
  on public.articles for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "admins delete articles"
  on public.articles for delete to authenticated
  using (public.is_admin());

revoke all on public.articles from anon, authenticated;
-- Anonymous visitors get an explicit column list: no created_by, no visit_count.
grant select (id, title, slug, description, category, tags, original_url, publisher_name,
              author_name, cover_image, published_at, redirect_delay, status, featured,
              created_at, updated_at)
  on public.articles to anon;
grant select, insert, update, delete on public.articles to authenticated;

-- Counts a view of the redirect page. Callable by visitors, touches nothing else.
create or replace function public.record_visit(p_slug text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.articles
     set visit_count = visit_count + 1
   where slug = p_slug and status = 'published';
$$;

revoke all on function public.record_visit(text) from public;
grant execute on function public.record_visit(text) to anon, authenticated;

-- Dashboard figures. Returns nothing for non-administrators.
create or replace function public.admin_stats()
returns table (total bigint, published bigint, drafts bigint, visits bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select count(*),
         count(*) filter (where status = 'published'),
         count(*) filter (where status = 'draft'),
         coalesce(sum(visit_count), 0)::bigint
    from public.articles
   where public.is_admin();
$$;

revoke all on function public.admin_stats() from public;
grant execute on function public.admin_stats() to authenticated;

-- ---------------------------------------------------------------------------
-- Site settings: a single editable row.
-- ---------------------------------------------------------------------------
create table public.site_settings (
  id smallint primary key default 1,
  site_name text not null default 'Threat Research Archive',
  tagline text not null default 'An index of threat intelligence research, linked to the original publications.',
  about_text text not null default 'This site indexes threat intelligence research published elsewhere. Each entry links to the original publication, which remains the source of record.',
  contact_email text,
  default_redirect_delay smallint not null default 3,
  updated_at timestamptz not null default now(),
  constraint site_settings_single_row check (id = 1),
  constraint site_settings_name_len check (char_length(site_name) between 2 and 80),
  constraint site_settings_tagline_len check (char_length(tagline) between 2 and 240),
  constraint site_settings_about_len check (char_length(about_text) between 2 and 5000),
  constraint site_settings_email_format check (
    contact_email is null or (char_length(contact_email) <= 254 and contact_email ~ '^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$')
  ),
  constraint site_settings_delay_range check (default_redirect_delay between 1 and 30)
);

insert into public.site_settings (id) values (1);

create trigger site_settings_set_updated_at
  before update on public.site_settings
  for each row execute function public.set_updated_at();

alter table public.site_settings enable row level security;

create policy "public reads site settings"
  on public.site_settings for select to anon, authenticated
  using (true);

create policy "admins update site settings"
  on public.site_settings for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

revoke all on public.site_settings from anon, authenticated;
grant select on public.site_settings to anon;
grant select, update on public.site_settings to authenticated;
