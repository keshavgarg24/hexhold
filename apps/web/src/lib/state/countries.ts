// Country names come from the browser itself, so they cost nothing to download.
import { searchKey } from '@hexhold/shared';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const SHORT_FORMS: Record<string, string> = { usa: 'US', america: 'US', uk: 'GB', britain: 'GB', uae: 'AE' };

const names =
  typeof Intl.DisplayNames === 'function'
    ? new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' })
    : null;

export function countryName(code: string): string {
  if (!/^[A-Z]{2}$/.test(code)) return '';
  return names?.of(code) ?? code;
}

let known: [key: string, code: string][] | null = null;

/** The country meant by "france", "india" or "usa", if any. */
export function countryCode(text: string): string | undefined {
  const wanted = searchKey(text);
  if (SHORT_FORMS[wanted]) return SHORT_FORMS[wanted];
  if (wanted.length === 2) return countryName(wanted.toUpperCase()) ? wanted.toUpperCase() : undefined;
  if (wanted.length < 3) return undefined;
  known ??= [...LETTERS].flatMap((a) =>
    [...LETTERS].flatMap((b): [string, string][] => {
      const name = names?.of(a + b);
      return name ? [[searchKey(name), a + b]] : [];
    }),
  );
  return (known.find(([key]) => key === wanted) ?? known.find(([key]) => key.startsWith(wanted)))?.[1];
}
