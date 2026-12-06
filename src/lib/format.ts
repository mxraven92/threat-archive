/** Formats a YYYY-MM-DD date for display, in UTC so the day never shifts. */
export function formatDate(value: string, style: 'long' | 'short' = 'long'): string {
  const d = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: style === 'long' ? 'long' : 'short',
    year: 'numeric',
  }).format(d);
}

export function yearOf(value: string): string {
  return value.slice(0, 4);
}

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Serialises JSON for an inline script tag without allowing a "</script>" breakout. */
export function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

export function siteOrigin(requestUrl: URL): string {
  const configured = import.meta.env.PUBLIC_SITE_URL as string | undefined;
  return (configured && configured.replace(/\/+$/, '')) || requestUrl.origin;
}
