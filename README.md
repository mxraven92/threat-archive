# Threat research archive

An independent index of threat intelligence research published elsewhere. Each entry stores only metadata (title, short description, category, date, publisher, original URL). Visitors open an entry at `/articles/[slug]`, see where it leads, and are sent to the original publication after a short, visible, stoppable countdown. Entries are managed through a private admin dashboard.

Stack: Astro 7, TypeScript (strictest), Tailwind CSS 4, Supabase (Postgres, Auth, RLS), Cloudflare Workers.

## Decisions worth knowing

- **Cloudflare Workers, not Pages.** The current `@astrojs/cloudflare` adapter (v13+, required by Astro 6 and 7) no longer supports Cloudflare Pages. It deploys to Workers with static assets, which Cloudflare also recommends for new projects. Git deploys use Workers Builds.
- **Server-rendered public pages.** New articles must appear without a rebuild, so listing, search and entry pages render on demand and send `Cache-Control: s-maxage=60`. Only the privacy policy is prerendered. Static assets and prerendered pages get their security headers from `public/_headers`.
- **No service-role key anywhere.** Every request, public or admin, uses the anon key plus the signed-in user's session. Authorisation is enforced by Postgres RLS and the `admin_users` table, not by the UI.
- **Cover images are URLs, not uploads.** The editor accepts an `https://` address. Visitors' browsers load it from that host (documented in the privacy policy). Supabase Storage uploads can be added later.
- **Categories are a fixed list** in `src/lib/categories.ts`. Edit it to change the list; the database stores the slug.
- **Redirect page views** are a counter incremented by the redirect page's script. It is not a visitor count: crawlers that execute scripts are included and there is no rate limit.

## Requirements

- Node.js 22.23.4 or newer (developed on 24)
- A Supabase project
- A Cloudflare account for deployment

## Install

```powershell
npm install
copy .env.example .env
```

If npm reports blocked install scripts, approve `esbuild` and `workerd` with `npm approve-scripts esbuild workerd`.

## Environment variables

| Variable | Where | Purpose |
| --- | --- | --- |
| `PUBLIC_SUPABASE_URL` | build time | Project URL, `https://<ref>.supabase.co` |
| `PUBLIC_SUPABASE_ANON_KEY` | build time | The **anon** (publishable) key. Safe to expose because RLS protects the data |
| `PUBLIC_SITE_URL` | build time | Canonical origin without trailing slash, e.g. `https://research.example.com`. Used for canonical links, sitemap, RSS and Open Graph |

Never put the `service_role` key in this project. It is not needed.

`PUBLIC_` values are inlined when the site is built, so set them in the environment where `astro build` runs (your shell, or Cloudflare build variables).

## Supabase setup

1. Create a project at supabase.com.
2. **Authentication, Sign In / Providers:** keep Email enabled and turn **off** "Allow new users to sign up". Administrators are created by you, in the dashboard. (Even with sign-ups on, a new account has no rights: RLS only trusts rows in `admin_users`.)
3. **Authentication, URL Configuration:** set the Site URL to your production origin.
4. **Project Settings, API:** copy the project URL and the anon key into `.env`.

## Database migrations

Run `supabase/migrations/0001_init.sql` once:

- In the Supabase dashboard, open **SQL Editor**, paste the file and run it, or
- With the Supabase CLI: `npx supabase link --project-ref <ref>` then `npx supabase db push`.

It creates `articles`, `site_settings` and `admin_users`, with constraints, indexes, triggers, RLS policies, column-level grants for anonymous visitors, and the `is_admin`, `record_visit` and `admin_stats` functions.

## Create the first administrator

1. In Supabase, **Authentication, Users, Add user, Create new user**. Enter an email and a strong password and tick "Auto Confirm User".
2. In the **SQL Editor**, grant that user admin rights:

```sql
insert into public.admin_users (user_id)
select id from auth.users where email = 'you@example.com';
```

3. Sign in at `/admin/login`. A user without a row in `admin_users` is rejected, even with a valid password.

To revoke access: `delete from public.admin_users where user_id = '<uuid>';`

Open `/admin/settings` first and set the publication name, front page statement, About text and optional public contact email.

## Local development

```powershell
npm run dev        # http://localhost:4321
npm run check      # astro check: types in .astro and .ts files
npm test           # unit tests and database policy tests
npm run build      # production build into dist/
npx astro preview  # run the built Worker locally
```

`npm test` runs the real migration against an in-memory Postgres (PGlite) and checks the RLS policies as the `anon` and `authenticated` roles, and tests URL and form validation. No Supabase project is needed for the tests.

## Deploy to Cloudflare (Workers Builds)

1. Push the repository to GitHub.
2. In Cloudflare: **Workers & Pages, Create application, Import a repository**.
3. Build command: `npx astro build`. Deploy command: `npx wrangler deploy`.
4. Under the build settings add the three variables above as **build variables** (not only runtime variables).
5. Deploy. Wrangler reads `wrangler.jsonc`; change `name` there if you want a different Worker name.

Manual deploy from your machine: `npx wrangler login`, then `npm run build && npx wrangler deploy` with the `PUBLIC_` variables set in your shell.

## Domain configuration

1. In Cloudflare, open the Worker, **Settings, Domains & Routes, Add, Custom domain**, and enter e.g. `research.example.com`. The domain's DNS must be on Cloudflare; the record is created for you.
2. Set `PUBLIC_SITE_URL` to `https://research.example.com` and redeploy so canonical URLs, the sitemap and the RSS feed use it.
3. Set the same URL as the Site URL in Supabase Authentication settings.
4. Submit `https://research.example.com/sitemap.xml` to the search consoles you use.

## Project structure

```
src/
  components/   Reusable Astro components (rows, pagination, redirect panel, forms)
  layouts/      BaseLayout (public, SEO metadata) and AdminLayout
  lib/          Business logic: validation, URL safety, data access, settings, formatting
  pages/        Public routes, feeds, /api/visit, and /admin/*
  scripts/      Browser script for the countdown
  middleware.ts Security headers, admin authentication and authorisation
supabase/migrations/   SQL schema and RLS
tests/                 Validation and RLS tests
```

## Security notes

- **Admin access** is decided on the server in `src/middleware.ts` for every `/admin` request: the session is validated with Supabase Auth (`getUser`) and the `is_admin()` database function must return true. Paths are decoded and normalised before matching.
- **Database authority.** RLS allows visitors to read published rows only, through an explicit column list that excludes `created_by` and `visit_count`. Only administrators can insert, update or delete. Nobody can write `admin_users` through the API. `visit_count` changes only through `record_visit()`.
- **Redirect safety.** The destination is never read from the request. It comes from the database, is validated on save (form validation and a database check constraint) and again on render: `http` and `https` only, no credentials, no whitespace or control characters. The destination host and full URL are shown before the redirect, the countdown can be stopped, and the link works without JavaScript.
- **Headers.** A strict Content-Security-Policy (`script-src 'self'`, no inline scripts), `X-Frame-Options: DENY`, `nosniff`, a referrer policy and a permissions policy. `/admin` responses are `no-store` and `noindex`.
- **CSRF.** Astro's origin check is enabled; session cookies are `HttpOnly`, `SameSite=Lax` and `Secure` in production.
- **Search input** is stripped of PostgREST filter and LIKE metacharacters before it reaches a query.
- Supabase Auth rate-limits sign-in attempts. Add a Cloudflare rate-limiting rule on `/admin/login` if you want a stricter limit.

## SEO

Each page has a unique title and description, a canonical URL, Open Graph and Twitter card tags. Entry pages carry `WebPage` structured data that names the original publisher and links to the original publication as the source. Filtered, paginated and reordered archive views are `noindex`. `/robots.txt` disallows `/admin` and `/api/`; `/sitemap.xml` and `/rss.xml` are generated from published articles.

Entry pages are indexable because they contain original, short summaries and clearly attribute and link to the publisher. If you prefer that only the original appears in search results, set `noindex` on the entry page in `src/pages/articles/[slug].astro`.
