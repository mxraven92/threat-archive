/** Fixed messages selected by a short code in the query string, so no user text is ever echoed. */
export const NOTICES: Record<string, { kind: 'ok' | 'error'; text: string }> = {
  created: { kind: 'ok', text: 'Article created.' },
  saved: { kind: 'ok', text: 'Changes saved.' },
  published: { kind: 'ok', text: 'Published. The article is now visible to visitors.' },
  unpublished: { kind: 'ok', text: 'Unpublished. The article is now a draft and hidden from visitors.' },
  deleted: { kind: 'ok', text: 'Article deleted.' },
  settings: { kind: 'ok', text: 'Settings saved.' },
  failed: { kind: 'error', text: 'That action failed. You may not be authorised, or the article no longer exists.' },
  invalid: { kind: 'error', text: 'The request was not valid.' },
};

export function noticeFor(code: string | null): { kind: 'ok' | 'error'; text: string } | null {
  return code && Object.hasOwn(NOTICES, code) ? (NOTICES[code] ?? null) : null;
}
