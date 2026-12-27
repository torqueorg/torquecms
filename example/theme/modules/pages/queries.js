import dbTables from './dbTables.js';
import { sanitizeRow } from '../../../../src/libs/html/sanitize.js';

const TABLE = 'pages';
const PAGE_FIELDS = dbTables[0].fields;

export function isPublished(page) {
  return page.published === '1' || page.published === 'true';
}

// Published pages, newest first.
export async function listPublishedPages(db) {
  const rows = await db.get(TABLE);

  return rows
    .filter(isPublished)
    .sort((a, b) => String(b.created).localeCompare(String(a.created)));
}

// Returns a published page with its content sanitized, or undefined.
export async function findPublishedPage(db, slug) {
  const page = await db.getOneBy(TABLE, 'slug', slug);

  if (!page || !isPublished(page)) {
    return undefined;
  }

  return sanitizeRow(page, PAGE_FIELDS);
}
