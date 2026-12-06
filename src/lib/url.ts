/**
 * Returns a normalised http(s) URL, or null if the value is not safe to link or redirect to.
 * Rejects other schemes (javascript:, data:, file:, ...), embedded credentials,
 * whitespace and control characters, backslashes and overlong values.
 */
export function safeExternalUrl(value: unknown, opts: { httpsOnly?: boolean } = {}): string | null {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (raw.length === 0 || raw.length > 2048) return null;
  if (/[\u0000- \u007f-\u009f\\]/.test(raw)) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const allowed = opts.httpsOnly ? ['https:'] : ['http:', 'https:'];
  if (!allowed.includes(url.protocol)) return null;
  if (url.username || url.password) return null;
  if (!url.hostname.includes('.')) return null;
  return url.href;
}

/** Host name shown to visitors as the destination, without a leading "www.". */
export function displayHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}
