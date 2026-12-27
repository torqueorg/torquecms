import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { v7 as uuid } from 'uuid';
import Sqlite from '../db/sqlite.js';
import crud from '../crud/index.js';
import theme from '../../../example/theme/index.js';
import { generate } from './index.js';

describe('static generate', () => {
  let db;
  let tmpRoot;
  let outDir;

  beforeAll(async () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'torquecms-static-'));
    outDir = path.join(tmpRoot, 'dist');

    const dbSchemas = theme.dbTables.map(dbTable => ({
      name: dbTable.name,
      fields: [...crud.fields, ...dbTable.fields]
    }));

    db = new Sqlite(path.join(tmpRoot, 'test.db'), dbSchemas);
    await db.ready;

    const now = new Date().toISOString();
    const rows = [
      {
        title: 'About',
        slug: 'about',
        content: '<p>About text</p>',
        published: '1'
      },
      {
        title: 'Contact',
        slug: 'contact',
        content: '<p>Contact text</p>',
        published: 'true'
      },
      {
        title: 'Draft',
        slug: 'draft',
        content: '<p>Draft text</p>',
        published: '0'
      },
      {
        title: 'Evil',
        slug: '../evil',
        content: '<p>Evil text</p>',
        published: '1'
      }
    ];

    for (const row of rows) {
      await db.addOne('pages', {
        id: uuid(),
        created: now,
        modified: now,
        ...row
      });
    }
  });

  afterAll(async () => {
    if (db) {
      await db.close();
    }
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('writes published pages and the home page only', async () => {
    const result = await generate({ db, theme, outDir, siteTitle: 'EXAMPLE' });

    expect(result).toEqual({ pages: 2, outDir });

    const about = fs.readFileSync(
      path.join(outDir, 'about', 'index.html'),
      'utf8'
    );
    const contact = fs.readFileSync(
      path.join(outDir, 'contact', 'index.html'),
      'utf8'
    );

    expect(about).toContain('About');
    expect(about).toContain('About text');
    expect(contact).toContain('Contact');
    expect(fs.existsSync(path.join(outDir, 'draft'))).toBe(false);
    expect(fs.existsSync(path.join(tmpRoot, 'evil'))).toBe(false);
    expect(fs.existsSync(path.join(outDir, 'index.html'))).toBe(true);
  });

  it('refuses to clean an unsafe outDir', async () => {
    await expect(
      generate({ db, theme, outDir: '/', siteTitle: 'EXAMPLE' })
    ).rejects.toThrow('Refusing to clean outDir');
  });
});
