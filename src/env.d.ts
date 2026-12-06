/// <reference types="astro/client" />

import type { SupabaseClient } from '@supabase/supabase-js';

declare global {
  namespace App {
    interface Locals {
      /** Session-bound Supabase client, set by middleware on /admin routes. */
      db: SupabaseClient;
      /** Verified administrator, set by middleware on /admin routes except the login page. */
      user: { id: string; email: string };
    }
  }
}

interface ImportMetaEnv {
  readonly PUBLIC_SUPABASE_URL: string;
  readonly PUBLIC_SUPABASE_ANON_KEY: string;
  readonly PUBLIC_SITE_URL?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
