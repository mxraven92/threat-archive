import { defineMiddleware } from 'astro:middleware';
import { isConfigured, sessionClient } from './lib/supabase';

/** Kept in sync with public/_headers, which covers prerendered pages. */
export const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

/** Decodes and lower-cases the path so encoded or differently-cased variants cannot slip past the guard. */
function normalise(p: string): string {
  let out = p;
  for (let i = 0; i < 3; i++) {
    try {
      const next = decodeURIComponent(out);
      if (next === out) break;
      out = next;
    } catch {
      break;
    }
  }
  return out.toLowerCase().replaceAll('\\', '/').replace(/\/{2,}/g, '/');
}

const isAdminPath = (p: string): boolean => p === '/admin' || p.startsWith('/admin/');
const isLoginPath = (p: string): boolean => p === '/admin/login' || p === '/admin/login/';

export const onRequest = defineMiddleware(async (context, next) => {
  const pathname = normalise(context.url.pathname);
  const admin = isAdminPath(pathname);

  if (admin) {
    if (!isConfigured()) {
      return new Response('Supabase is not configured. See README.md.', { status: 503 });
    }
    const db = sessionClient(context.request, context.cookies);
    context.locals.db = db;

    if (!isLoginPath(pathname)) {
      // getUser() validates the token with Supabase Auth; getSession() would only read the cookie.
      const { data } = await db.auth.getUser();
      const user = data.user;
      let authorised = false;
      if (user) {
        // Authorisation comes from the admin_users table, checked by the database.
        const { data: isAdmin } = await db.rpc('is_admin');
        authorised = isAdmin === true;
      }
      if (!user || !authorised) {
        const res = context.redirect('/admin/login' + (user ? '?e=forbidden' : ''), 303);
        res.headers.set('Cache-Control', 'no-store');
        return res;
      }
      context.locals.user = { id: user.id, email: user.email ?? '' };
    }
  }

  const response = await next();

  for (const [k, v] of Object.entries(SECURITY_HEADERS)) response.headers.set(k, v);

  if (admin) {
    response.headers.set('Cache-Control', 'no-store');
    response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  } else if (
    context.request.method === 'GET' &&
    response.status === 200 &&
    !response.headers.has('Cache-Control') &&
    !pathname.startsWith('/api/')
  ) {
    response.headers.set('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');
  }
  return response;
});
