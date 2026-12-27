// Slug helpers for URL paths. Cyrillic (Ukrainian and Russian) is transliterated
// first, so titles in those alphabets produce readable ASCII slugs.

const MAX_LENGTH = 80;
const FALLBACK = 'page';

// First path segments owned by the app or by static files. A page with one of
// these slugs would be shadowed by the route or file of the same name.
export const RESERVED_SLUGS = Object.freeze([
  'admin',
  'uploads',
  'vendor',
  'styles',
  'js',
  'icons',
  'files',
  'manifest.json',
  'favicon.png'
]);

const RESERVED = new Set(RESERVED_SLUGS);

export function isReservedSlug(slug) {
  return RESERVED.has(String(slug ?? ''));
}

const CYRILLIC = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'h',
  ґ: 'g',
  д: 'd',
  е: 'e',
  є: 'ie',
  ж: 'zh',
  з: 'z',
  и: 'y',
  і: 'i',
  ї: 'i',
  й: 'i',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ь: '',
  ъ: '',
  ы: 'y',
  э: 'e',
  ю: 'iu',
  я: 'ia',
  ё: 'e'
};

// Apostrophes are dropped, so "п'ять" becomes "piat" and not "p-iat".
const APOSTROPHES = /['’ʼ]/g;

export function slugify(text) {
  const transliterated = String(text ?? '')
    .toLowerCase()
    .replace(APOSTROPHES, '')
    .replace(/[Ѐ-ӿ]/g, char => CYRILLIC[char] ?? '');

  const slug = transliterated
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_LENGTH)
    .replace(/-+$/, '');

  return slug || FALLBACK;
}

// Returns base, base-2, base-3 ... The first value that is not reserved and
// that no other row uses. excludeId is the id of the row being updated, which
// may keep its own value.
export async function uniqueSlug(db, table, base, excludeId, column = 'slug') {
  let candidate = base;
  let counter = 2;

  for (;;) {
    if (!isReservedSlug(candidate)) {
      const existing = await db.getOneBy(table, column, candidate);

      if (!existing || existing.id === excludeId) {
        return candidate;
      }
    }

    candidate = `${base}-${counter}`;
    counter += 1;
  }
}
