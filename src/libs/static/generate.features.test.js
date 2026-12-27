import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Sqlite from '../db/sqlite.js';
import crud from '../crud/index.js';
import theme from '../../../example/theme/index.js';
import { generate } from './index.js';

describe('static generate (home list, uploads, old content)', () => {
  let db;
  let tmpRoot;
  let outDir;
  let uploadsDir;

  beforeAll(async () => {
    tmpRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'torquecms-static-features-')
    );
    outDir = path.join(tmpRoot, 'dist');
    uploadsDir = path.join(tmpRoot, 'uploads');
    fs.mkdirSync(uploadsDir);
    fs.writeFileSync(
      path.join(uploadsDir, 'pic.png'),
      Buffer.from([0x89, 0x50, 0x4e, 0x47])
    );

    const dbSchemas = theme.dbTables.map(dbTable => ({
      name: dbTable.name,
      fields: [...crud.fields, ...dbTable.fields]
    }));

    db = new Sqlite(path.join(tmpRoot, 'test.db'), dbSchemas);
    await db.ready;

    const rows = [
      {
        id: 'old',
        title: 'Older',
        slug: 'older',
        published: '1',
        created: '2026-01-01T00:00:00.000Z'
      },
      {
        id: 'new',
        title: 'Newer',
        slug: 'newer',
        published: '1',
        created: '2026-03-01T00:00:00.000Z'
      },
      {
        id: 'draft',
        title: 'Draft',
        slug: 'draft-page',
        published: '0',
        created: '2026-04-01T00:00:00.000Z'
      },
      {
        id: 'legacy',
        title: 'Legacy',
        slug: 'legacy',
        published: '1',
        created: '2025-01-01T00:00:00.000Z',
        content:
          '<p>Safe</p><script>alert("old")</script><img src="x" onerror="alert(1)">'
      }
    ];

    for (const row of rows) {
      await db.addOne('pages', { modified: row.created, content: '', ...row });
    }
  });

  afterAll(async () => {
    if (db) {
      await db.close();
    }
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('lists only published pages on the home page, newest first', async () => {
    await generate({ db, theme, outDir, siteTitle: 'EXAMPLE', uploadsDir });

    const home = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');

    expect(home).toContain('href="/newer/"');
    expect(home).toContain('href="/older/"');
    expect(home).not.toContain('draft-page');
    expect(home.indexOf('/newer/')).toBeLessThan(home.indexOf('/older/'));
  });

  it('copies the uploads folder into the output', async () => {
    expect(fs.existsSync(path.join(outDir, 'uploads', 'pic.png'))).toBe(true);
  });

  it('sanitizes old unsafe content when it renders a page', async () => {
    const legacy = fs.readFileSync(
      path.join(outDir, 'legacy', 'index.html'),
      'utf8'
    );

    expect(legacy).toContain('<p>Safe</p>');
    expect(legacy).not.toContain('alert(');
    expect(legacy).not.toContain('onerror');
  });

  it('works without an uploads folder', async () => {
    const plainOut = path.join(tmpRoot, 'plain');

    await generate({
      db,
      theme,
      outDir: plainOut,
      siteTitle: 'EXAMPLE',
      uploadsDir: path.join(tmpRoot, 'missing')
    });

    expect(fs.existsSync(path.join(plainOut, 'uploads'))).toBe(false);
    expect(fs.existsSync(path.join(plainOut, 'index.html'))).toBe(true);
  });
});
