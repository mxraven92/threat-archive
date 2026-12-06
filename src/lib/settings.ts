import type { SupabaseClient } from '@supabase/supabase-js';
import type { SettingsInput } from './validation';

export interface SiteSettings extends SettingsInput {
  updated_at?: string;
}

export const DEFAULT_SETTINGS: SiteSettings = {
  site_name: 'Threat Research Archive',
  tagline: 'An index of threat intelligence research, linked to the original publications.',
  about_text:
    'This site indexes threat intelligence research published elsewhere. Each entry links to the original publication, which remains the source of record.',
  contact_email: null,
  default_redirect_delay: 3,
};

export async function getSettings(db: SupabaseClient): Promise<SiteSettings> {
  try {
    const { data } = await db
      .from('site_settings')
      .select('site_name,tagline,about_text,contact_email,default_redirect_delay,updated_at')
      .eq('id', 1)
      .maybeSingle();
    return (data as SiteSettings | null) ?? DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(db: SupabaseClient, input: SettingsInput): Promise<boolean> {
  const { data, error } = await db.from('site_settings').update(input).eq('id', 1).select('id');
  return !error && (data?.length ?? 0) > 0;
}
