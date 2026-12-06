/** Categories offered in the editor and navigation. Stored in the database as the slug. */
export const CATEGORIES = [
  { slug: 'threat-actors', label: 'Threat actors' },
  { slug: 'malware-analysis', label: 'Malware analysis' },
  { slug: 'incident-response', label: 'Incident response' },
  { slug: 'vulnerabilities', label: 'Vulnerabilities' },
  { slug: 'campaigns', label: 'Campaigns' },
  { slug: 'detection-engineering', label: 'Detection engineering' },
  { slug: 'research', label: 'Research' },
] as const;

export type CategorySlug = (typeof CATEGORIES)[number]['slug'];

export function categoryLabel(slug: string): string {
  return CATEGORIES.find((c) => c.slug === slug)?.label ?? slug;
}

export function isCategory(slug: string): slug is CategorySlug {
  return CATEGORIES.some((c) => c.slug === slug);
}
