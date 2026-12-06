import type { SupabaseClient } from '@supabase/supabase-js';
import { isConfigured, publicClient } from './supabase';
import { DEFAULT_SETTINGS, getSettings, type SiteSettings } from './settings';

/** Anonymous database client for public pages, or null when Supabase is not configured. */
export function publicDb(): SupabaseClient | null {
  return isConfigured() ? publicClient() : null;
}

export async function loadPublic(): Promise<{ db: SupabaseClient | null; settings: SiteSettings }> {
  const db = publicDb();
  return { db, settings: db ? await getSettings(db) : DEFAULT_SETTINGS };
}
