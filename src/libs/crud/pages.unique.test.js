import fs from 'node:fs';
import path from 'node:path';
import Sqlite from '../db/sqlite.js';
import crud from './index.js';
import { uniqueConstraintError, validateUnique } from './fields.js';
import pagesTables from '../../../example/theme/modules/pages/dbTables.js';

const dbPath = path.join(
  import.meta.dirname,
  `pages-unique-test-${Date.now()}.db`
);

const dbTable = {
  name: 'pages',
  fields: [...crud.fields, ...pagesTables[0].fields]
};

const pageRow = (id, slug) => ({
  id,
  title: `Title ${id}`,
  slug,
  content: '',
  published: '0',
  created: 'c',
  modified: 'm'
});

describe('pages slug uniqueness (database)', () => {
  let db;

  beforeAll(async () => {
    db = new Sqlite(dbPath, [dbTable]);
    await db.ready;
  });

  afterAll(async () => {
    await db.close();

    if (fs.existsSync(dbPath)) {
      fs.unlinkSync(dbPath);
    }
  });

  beforeEach(async () => {
    for (const row of await db.get('pages')) {
      await db.removeOne('pages', row.id);
    }
  });

  it('creates the slug column with a UNIQUE constraint', async () => {
    const [[table]] = await db.db.query(
      "SELECT sql FROM sqlite_master WHERE type='table' AND name='pages'",
      { raw: true }
    );

    expect(table.sql).toMatch(/slug TEXT UNIQUE NOT NULL/);
  });

  it('rejects a duplicate slug inserted directly', async () => {
    await db.addOne('pages', pageRow('db-1', 'same-slug'));

    await expect(
      db.addOne('pages', pageRow('db-2', 'same-slug'))
    ).rejects.toMatchObject({
      name: 'SequelizeUniqueConstraintError',
      parent: {
        message: expect.stringMatching(/UNIQUE constraint failed: pages\.slug/)
      }
    });

    expect(await db.get('pages')).toHaveLength(1);
  });

  it('validateUnique reports a slug used by another row only', async () => {
    await db.addOne('pages', pageRow('v-1', 'taken'));

    const other = await validateUnique(
      db,
      dbTable,
      { title: 'x', slug: 'taken' },
      undefined
    );
    const self = await validateUnique(
      db,
      dbTable,
      { title: 'x', slug: 'taken' },
      'v-1'
    );
    const free = await validateUnique(
      db,
      dbTable,
      { title: 'x', slug: 'free' },
      undefined
    );

    expect(other).toEqual(['Slug (URL) is already used']);
    expect(self).toEqual([]);
    expect(free).toEqual([]);
  });

  it('uniqueConstraintError maps the SQLite message to the field label', () => {
    const err = new Error(
      'SQLITE_CONSTRAINT: UNIQUE constraint failed: pages.slug'
    );

    expect(uniqueConstraintError(dbTable, err)).toBe(
      'Slug (URL) is already used'
    );
  });

  it('uniqueConstraintError reads the wrapped Sequelize error', () => {
    const err = Object.assign(new Error('Validation error'), {
      name: 'SequelizeUniqueConstraintError',
      parent: new Error(
        'SQLITE_CONSTRAINT: UNIQUE constraint failed: pages.slug'
      )
    });

    expect(uniqueConstraintError(dbTable, err)).toBe(
      'Slug (URL) is already used'
    );
  });

  it('uniqueConstraintError falls back to a generic message', () => {
    const err = Object.assign(new Error('Validation error'), {
      name: 'SequelizeUniqueConstraintError'
    });

    expect(uniqueConstraintError(dbTable, err)).toBe(
      'A unique value is already used'
    );
  });

  it('uniqueConstraintError ignores other errors', () => {
    expect(uniqueConstraintError(dbTable, new Error('disk I/O error'))).toBe(
      null
    );
  });
});
