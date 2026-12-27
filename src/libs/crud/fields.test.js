import {
  collectValues,
  editableFields,
  fillSlugs,
  validate
} from './fields.js';

const baseFields = [
  { name: '_id', type: 'INTEGER', params: ['PRIMARY', 'KEY', 'AUTOINCREMENT'] },
  { name: 'id', type: 'TEXT', params: ['UNIQUE', 'NOT', 'NULL'] },
  { name: 'created', type: 'TEXT', params: ['NOT', 'NULL'] },
  { name: 'modified', type: 'TEXT', params: ['NOT', 'NULL'] }
];

const dbTable = {
  name: 'pages',
  fields: [
    ...baseFields,
    {
      name: 'title',
      type: 'TEXT',
      params: ['NOT', 'NULL'],
      required: true
    },
    {
      name: 'slug',
      type: 'TEXT',
      params: ['NOT', 'NULL'],
      label: 'Slug (URL)',
      required: true,
      pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$',
      reserved: true,
      slugFrom: 'title'
    },
    {
      name: 'content',
      type: 'TEXT',
      params: ['NOT', 'NULL'],
      input: 'textarea'
    },
    {
      name: 'published',
      type: 'TEXT',
      params: ['NOT', 'NULL'],
      input: 'checkbox'
    }
  ]
};

describe('editableFields', () => {
  it('excludes base fields', () => {
    expect(editableFields(dbTable).map(field => field.name)).toEqual([
      'title',
      'slug',
      'content',
      'published'
    ]);
  });
});

describe('collectValues', () => {
  it('keeps only editable field names', () => {
    const values = collectValues(dbTable, {
      id: 'forged',
      _id: '99',
      created: '2000-01-01',
      modified: '2000-01-01',
      hacker: 'x',
      title: 'Hello',
      slug: 'hello',
      content: '<p>x</p>',
      published: '1'
    });

    expect(Object.keys(values).sort()).toEqual(
      ['content', 'published', 'slug', 'title'].sort()
    );
    expect(values.title).toBe('Hello');
  });

  it('maps checkbox values to 1 or 0', () => {
    expect(collectValues(dbTable, { published: '1' }).published).toBe('1');
    expect(collectValues(dbTable, { published: 'true' }).published).toBe('1');
    expect(collectValues(dbTable, { published: '' }).published).toBe('0');
    expect(collectValues(dbTable, {}).published).toBe('0');
  });

  it.each(['0', 'false', 'off', '', '  0  ', 'FALSE'])(
    'treats the posted value %p as not checked',
    posted => {
      expect(collectValues(dbTable, { published: posted }).published).toBe('0');
    }
  );

  it.each(['1', 'true', 'on', 'ON'])(
    'treats the posted value %p as checked',
    posted => {
      expect(collectValues(dbTable, { published: posted }).published).toBe('1');
    }
  );

  it('trims single-line values but not textarea values', () => {
    const values = collectValues(dbTable, {
      title: '  Hi  ',
      slug: ' hi ',
      content: '  a\n'
    });

    expect(values.title).toBe('Hi');
    expect(values.slug).toBe('hi');
    expect(values.content).toBe('  a\n');
  });

  it('returns empty strings for missing text fields', () => {
    const values = collectValues(dbTable, {});

    expect(values.title).toBe('');
    expect(values.slug).toBe('');
    expect(values.content).toBe('');
  });
});

describe('validate', () => {
  it('returns no errors for valid values', () => {
    const values = collectValues(dbTable, {
      title: 'Hello',
      slug: 'hello-world',
      content: '',
      published: '0'
    });

    expect(validate(dbTable, values)).toEqual([]);
  });

  it('reports required fields that are empty or only spaces', () => {
    expect(validate(dbTable, { title: '', slug: 'a' })).toEqual([
      'title is required'
    ]);
    expect(validate(dbTable, { title: '   ', slug: 'a' })).toEqual([
      'title is required'
    ]);
  });

  it('uses the label in messages and checks the pattern', () => {
    expect(validate(dbTable, { title: 'T', slug: 'Bad Slug' })).toEqual([
      'Slug (URL) is invalid'
    ]);
    expect(validate(dbTable, { title: 'T', slug: '-bad' })).toEqual([
      'Slug (URL) is invalid'
    ]);
  });

  it('rejects reserved slugs typed by hand', () => {
    expect(validate(dbTable, { title: 'T', slug: 'admin' })).toEqual([
      'Slug (URL) "admin" is reserved. Choose another value'
    ]);
    expect(validate(dbTable, { title: 'T', slug: 'favicon.png' })).toEqual([
      'Slug (URL) "favicon.png" is reserved. Choose another value'
    ]);
  });

  it('allows slugs that only start like a reserved word', () => {
    expect(validate(dbTable, { title: 'T', slug: 'admin-guide' })).toEqual([]);
  });

  it('skips the pattern for empty optional values', () => {
    const table = {
      name: 'x',
      fields: [{ name: 'code', pattern: '^[A-Z]+$' }]
    };

    expect(validate(table, { code: '' })).toEqual([]);
    expect(validate(table, { code: 'abc' })).toEqual(['code is invalid']);
  });
});

describe('fillSlugs', () => {
  // Fake db with the same getOneBy contract as src/libs/db/sqlite.js.
  const fakeDb = rows => ({
    getOneBy: async (table, column, value) =>
      rows.find(row => row[column] === value)
  });

  it('turns an empty slug into a value from the title', async () => {
    const values = { title: 'Hello World', slug: '' };

    await fillSlugs(fakeDb([]), dbTable, values);

    expect(values.slug).toBe('hello-world');
  });

  it('adds a suffix when the title gives a reserved word', async () => {
    const values = { title: 'Admin', slug: '' };

    await fillSlugs(fakeDb([]), dbTable, values);

    expect(values.slug).toBe('admin-2');
  });

  it('keeps a typed slug unchanged', async () => {
    const values = { title: 'Admin', slug: 'admin' };

    await fillSlugs(fakeDb([]), dbTable, values);

    expect(values.slug).toBe('admin');
  });
});
