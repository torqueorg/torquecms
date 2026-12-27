import { sanitizeHtml } from '../html/sanitize.js';
import { isReservedSlug, slugify, uniqueSlug } from '../slug.js';

export const BASE_FIELDS = ['_id', 'id', 'created', 'modified'];

// Posted checkbox values that mean "not checked". An unchecked box is usually
// not posted at all, but some clients send one of these values.
const UNCHECKED_VALUES = new Set(['', '0', 'false', 'off']);

export function editableFields(dbTable) {
  return dbTable.fields.filter(field => !BASE_FIELDS.includes(field.name));
}

// Whitelist: only editable field names are returned. Unknown keys and base
// fields (id, _id, created, modified) from the request are never copied.
export function collectValues(dbTable, fieldsSingle = {}) {
  const values = {};

  for (const field of editableFields(dbTable)) {
    const raw = fieldsSingle[field.name];

    if (field.input === 'checkbox') {
      const text = String(raw ?? '').trim().toLowerCase();
      const checked =
        raw !== undefined && raw !== null && !UNCHECKED_VALUES.has(text);
      values[field.name] = checked ? '1' : '0';
    } else if (field.input === 'textarea' || field.input === 'richtext') {
      values[field.name] = String(raw ?? '');
    } else {
      values[field.name] = String(raw ?? '').trim();
    }
  }

  for (const field of editableFields(dbTable)) {
    if (field.sanitize === 'html') {
      values[field.name] = sanitizeHtml(values[field.name]);
    }
  }

  return values;
}

// Fills empty fields that declare slugFrom (for example a slug from the title).
// Runs before validate(), so the generated value satisfies `required`. A typed
// slug is kept as it is and still goes through the pattern and unique checks.
export async function fillSlugs(db, dbTable, values, excludeId) {
  for (const field of editableFields(dbTable)) {
    if (!field.slugFrom) {
      continue;
    }

    if (String(values[field.name] ?? '').trim() !== '') {
      continue;
    }

    const source = String(values[field.slugFrom] ?? '');

    values[field.name] = await uniqueSlug(
      db,
      dbTable.name,
      slugify(source),
      excludeId,
      field.name
    );
  }

  return values;
}

export function validate(dbTable, values) {
  const errors = [];

  for (const field of editableFields(dbTable)) {
    const label = field.label || field.name;
    const value = String(values[field.name] ?? '');

    if (field.required && value.trim() === '') {
      errors.push(`${label} is required`);
    } else if (field.reserved && value !== '' && isReservedSlug(value)) {
      errors.push(`${label} "${value}" is reserved. Choose another value`);
    } else if (
      field.pattern &&
      value !== '' &&
      !new RegExp(field.pattern).test(value)
    ) {
      errors.push(`${label} is invalid`);
    }
  }

  return errors;
}

// App-level uniqueness check for fields with `unique: true`. excludeId is the
// id of the row being updated, so a row may keep its own value.
export async function validateUnique(db, dbTable, values, excludeId) {
  const errors = [];

  for (const field of editableFields(dbTable)) {
    if (!field.unique) {
      continue;
    }

    const label = field.label || field.name;
    const value = String(values[field.name] ?? '');

    if (value.trim() === '') {
      continue;
    }

    const existing = await db.getOneBy(dbTable.name, field.name, value);

    if (existing && existing.id !== excludeId) {
      errors.push(`${label} is already used`);
    }
  }

  return errors;
}

// Maps a database unique-constraint error to a form error message. Returns
// null for any other error, so the caller can keep its 500 handling.
export function uniqueConstraintError(dbTable, err) {
  // Sequelize wraps the SQLite error: its message is 'Validation error', and
  // the SQLite text is in err.parent / err.original.
  const text = [err?.message, err?.parent?.message, err?.original?.message]
    .filter(Boolean)
    .join('\n');
  const isUnique =
    err?.name === 'SequelizeUniqueConstraintError' ||
    text.includes('UNIQUE constraint failed');

  if (!isUnique) {
    return null;
  }

  const match = /UNIQUE constraint failed: \w+\.(\w+)/.exec(text);
  const column = match ? match[1] : err?.errors?.[0]?.path;
  const field =
    column && editableFields(dbTable).find(item => item.name === column);

  return field
    ? `${field.label || field.name} is already used`
    : 'A unique value is already used';
}
