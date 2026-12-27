import {
  RESERVED_SLUGS,
  isReservedSlug,
  slugify,
  uniqueSlug
} from './slug.js';

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

describe('slugify', () => {
  it.each([
    ['Hello World', 'hello-world'],
    ['  Spaces   and -- dashes  ', 'spaces-and-dashes'],
    ['Punctuation!? Yes, really...', 'punctuation-yes-really'],
    ['Café Crème', 'cafe-creme'],
    ['Crème brûlée', 'creme-brulee'],
    ['Привіт, світе!', 'pryvit-svite'],
    ['Москва Ёлка', 'moskva-elka'],
    ["П'ять хвилин", 'piat-khvylyn'],
    ['Щука і їжак', 'shchuka-i-izhak'],
    ['Ювілей 2026', 'iuvilei-2026'],
    ['100% Real: Tests', '100-real-tests']
  ])('turns %p into %p', (input, expected) => {
    expect(slugify(input)).toBe(expected);
  });

  it('returns the fallback for empty or symbol-only input', () => {
    expect(slugify('')).toBe('page');
    expect(slugify('   ')).toBe('page');
    expect(slugify('!!!')).toBe('page');
    expect(slugify(null)).toBe('page');
    expect(slugify(undefined)).toBe('page');
  });

  it('caps the result at 80 characters with no trailing dash', () => {
    const long = slugify('a'.repeat(200));
    expect(long).toBe('a'.repeat(80));

    const words = slugify('word '.repeat(40));
    expect(words.length).toBeLessThanOrEqual(80);
    expect(words.endsWith('-')).toBe(false);
    expect(words).toMatch(SLUG_PATTERN);
  });

  it('always produces a value that matches the page slug pattern', () => {
    for (const input of ['Привіт, світе!', 'A/B\\C', 'ÅÄÖ', '漢字 test']) {
      expect(slugify(input)).toMatch(SLUG_PATTERN);
    }
  });
});

describe('reserved slugs', () => {
  it('lists the reserved first path segments', () => {
    expect([...RESERVED_SLUGS].sort()).toEqual(
      [
        'admin',
        'uploads',
        'vendor',
        'styles',
        'js',
        'icons',
        'files',
        'manifest.json',
        'favicon.png'
      ].sort()
    );
  });

  it('detects reserved values and ignores others', () => {
    expect(isReservedSlug('admin')).toBe(true);
    expect(isReservedSlug('favicon.png')).toBe(true);
    expect(isReservedSlug('administrators')).toBe(false);
    expect(isReservedSlug('about')).toBe(false);
    expect(isReservedSlug(undefined)).toBe(false);
  });
});

describe('uniqueSlug', () => {
  // Fake db with the same getOneBy contract as src/libs/db/sqlite.js.
  const fakeDb = rows => ({
    getOneBy: async (table, column, value) =>
      rows.find(row => row[column] === value)
  });

  it('returns the base when no row uses it', async () => {
    expect(await uniqueSlug(fakeDb([]), 'pages', 'about')).toBe('about');
  });

  it('adds -2, -3 ... until a free value is found', async () => {
    const db = fakeDb([
      { id: 'a', slug: 'about' },
      { id: 'b', slug: 'about-2' }
    ]);

    expect(await uniqueSlug(db, 'pages', 'about')).toBe('about-3');
  });

  it('keeps the base value for the row being updated', async () => {
    const db = fakeDb([{ id: 'me', slug: 'about' }]);

    expect(await uniqueSlug(db, 'pages', 'about', 'me')).toBe('about');
  });

  it('checks the given column', async () => {
    const db = fakeDb([{ id: 'x', code: 'about' }]);

    expect(await uniqueSlug(db, 'pages', 'about', undefined, 'code')).toBe(
      'about-2'
    );
  });

  it('skips reserved words and adds a suffix', async () => {
    expect(await uniqueSlug(fakeDb([]), 'pages', 'admin')).toBe('admin-2');
    expect(await uniqueSlug(fakeDb([]), 'pages', 'js')).toBe('js-2');
  });

  it('skips the reserved value and any used suffix', async () => {
    const db = fakeDb([{ id: 'a', slug: 'uploads-2' }]);

    expect(await uniqueSlug(db, 'pages', 'uploads')).toBe('uploads-3');
  });
});
