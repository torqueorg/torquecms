import { v7 as uuid } from 'uuid';
import crud from '../src/libs/crud/index.js';
import dbs from '../src/libs/db/index.js';
import { generate } from '../src/libs/static/index.js';
import { buildGenerateArgs } from './staticConfig.js';
import theme from './theme/index.js';

// Refuse to run without DB_PATH, so the tracked example/example.db is never
// changed by accident. Checked before any database is opened.
if (!process.env.DB_PATH) {
  console.error(
    'Error: DB_PATH is not set. Set DB_PATH to the database file to build from, ' +
      'for example: DB_PATH=/tmp/site.db npm run build:static'
  );
  process.exit(1);
}

const dbPath = process.env.DB_PATH;

const samplePages = [
  {
    title: 'About',
    slug: 'about',
    content: '<p>About this example site.</p>',
    published: '1'
  },
  {
    title: 'Contact',
    slug: 'contact',
    content: '<p>Contact us at the usual place.</p>',
    published: '1'
  },
  {
    title: 'Draft',
    slug: 'draft',
    content: '<p>Not for publication.</p>',
    published: '0'
  }
];

async function seedIfEmpty(db) {
  const existing = await db.get('pages');

  if (existing.length) {
    return;
  }

  const now = new Date().toISOString();

  for (const page of samplePages) {
    await db.addOne('pages', {
      id: uuid(),
      created: now,
      modified: now,
      ...page
    });
  }
}

const dbSchemas = theme.dbTables.map(dbTable => ({
  name: dbTable.name,
  fields: [...crud.fields, ...dbTable.fields]
}));
const db = new dbs.sqlite(dbPath, dbSchemas);

try {
  await db.ready;
  await seedIfEmpty(db);

  const result = await generate(
    buildGenerateArgs({ db, theme, dbPath, outDir: process.env.OUT_DIR })
  );

  console.log(`Generated ${result.pages} page(s) in ${result.outDir}`);
} finally {
  await db.close();
}
