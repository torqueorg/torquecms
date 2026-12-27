import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import expressLayouts from 'express-ejs-layouts';
import Sqlite from '../db/sqlite.js';
import crud from './index.js';
import pagesTables from '../../../example/theme/modules/pages/dbTables.js';

const dbPath = path.join(import.meta.dirname, `crud-test-${Date.now()}.db`);
const themeViews = path.join(
  import.meta.dirname,
  '../../../example/theme/views'
);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const dbTable = {
  name: 'pages',
  fields: [...crud.fields, ...pagesTables[0].fields]
};

describe('crud admin routes', () => {
  let db;
  let server;
  let base;

  const post = (urlPath, data) =>
    fetch(`${base}${urlPath}`, {
      method: 'POST',
      redirect: 'manual',
      body: new URLSearchParams(data)
    });

  const get = urlPath => fetch(`${base}${urlPath}`, { redirect: 'manual' });

  const allRows = () => db.get('pages');

  const firstRow = async () => (await allRows())[0];

  beforeAll(async () => {
    db = new Sqlite(dbPath, [dbTable]);
    await db.ready;

    const app = express();

    app.set('views', [crud.views, themeViews]);
    app.set('view engine', 'ejs');
    app.set('layout', 'layouts/layoutBase');
    app.set('DB', db);
    app.use(express.json());
    app.use(express.urlencoded({ extended: false }));
    app.use(expressLayouts);

    const router = express.Router();

    crud.crud(dbTable).forEach(route => {
      router[route.method](route.path, route.callback);
    });
    app.use(router);

    await new Promise(resolve => {
      server = app.listen(0, '127.0.0.1', resolve);
    });

    base = `http://127.0.0.1:${server.address().port}`;
  });

  afterAll(async () => {
    if (server) {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }

    if (db) {
      await db.close();
    }

    if (fs.existsSync(dbPath)) {
      fs.unlinkSync(dbPath);
    }
  });

  beforeEach(async () => {
    for (const row of await allRows()) {
      await db.removeOne('pages', row.id);
    }
  });

  it('GET /admin/pages/add renders an empty form posting to /admin/pages/add', async () => {
    const response = await get('/admin/pages/add');
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(html).toContain('action="/admin/pages/add"');
    expect(html).toContain('name="slug"');
  });

  it('POST /admin/pages/add creates a row and ignores id and created from the form', async () => {
    const response = await post('/admin/pages/add', {
      title: 'Hello',
      slug: 'hello-world',
      content: '<p>Hi</p>',
      published: '1',
      id: 'forged-id',
      created: '2000-01-01T00:00:00.000Z',
      modified: '2000-01-01T00:00:00.000Z'
    });

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/admin/pages');

    const rows = await allRows();
    expect(rows).toHaveLength(1);

    const row = rows[0];
    expect(row.id).toMatch(UUID);
    expect(row.id).not.toBe('forged-id');
    expect(row.created).not.toBe('2000-01-01T00:00:00.000Z');
    expect(row.created).toBe(row.modified);
    expect(new Date(row.created).toISOString()).toBe(row.created);
    expect(row.title).toBe('Hello');
    expect(row.slug).toBe('hello-world');
    expect(row.published).toBe('1');
  });

  it('POST /admin/pages/add with an invalid slug returns 400 and stores nothing', async () => {
    const response = await post('/admin/pages/add', {
      title: 'Bad',
      slug: 'Not Valid',
      content: '',
      published: '0'
    });
    const html = await response.text();

    expect(response.status).toBe(400);
    expect(html).toContain('Slug (URL) is invalid');
    expect(await allRows()).toHaveLength(0);
  });

  it('GET edit page shows values escaped', async () => {
    await post('/admin/pages/add', {
      title: '<script>x</script>',
      slug: 'escaped',
      content: '',
      published: '0'
    });
    const row = await firstRow();

    const response = await get(`/admin/pages/${row.id}/edit`);
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(html).not.toContain('<script>x</script>');
    expect(html).toContain('&lt;script&gt;x&lt;/script&gt;');
    expect(html).toContain(`action="/admin/pages/${row.id}"`);
  });

  it('POST /admin/pages/:id updates the row and changes modified', async () => {
    const old = '2000-01-01T00:00:00.000Z';
    await db.addOne('pages', {
      id: 'row-1',
      title: 'Old',
      slug: 'old',
      content: '',
      published: '0',
      created: old,
      modified: old
    });

    const response = await post('/admin/pages/row-1', {
      title: 'New',
      slug: 'new-slug',
      content: 'Body',
      published: '1',
      created: 'changed',
      id: 'changed'
    });

    expect(response.status).toBe(302);

    const row = await db.getOne('pages', 'row-1');
    expect(row.title).toBe('New');
    expect(row.slug).toBe('new-slug');
    expect(row.published).toBe('1');
    expect(row.created).toBe(old);
    expect(row.modified).not.toBe(old);
  });

  it('PUT /admin/pages/:id is an alias of the update', async () => {
    await db.addOne('pages', {
      id: 'row-put',
      title: 'Before',
      slug: 'before',
      content: '',
      published: '0',
      created: 'c',
      modified: 'm'
    });

    const response = await fetch(`${base}/admin/pages/row-put`, {
      method: 'PUT',
      redirect: 'manual',
      body: new URLSearchParams({
        title: 'After',
        slug: 'after',
        content: '',
        published: '0'
      })
    });

    expect(response.status).toBe(302);
    expect((await db.getOne('pages', 'row-put')).title).toBe('After');
  });

  it('POST /admin/pages/:id/delete removes the row', async () => {
    await db.addOne('pages', {
      id: 'row-del',
      title: 'Gone',
      slug: 'gone',
      content: '',
      published: '0',
      created: 'c',
      modified: 'm'
    });

    const response = await post('/admin/pages/row-del/delete', {});

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/admin/pages');
    expect(await db.getOne('pages', 'row-del')).toBeUndefined();
  });

  it('returns 404 for an unknown id on edit, update, delete and get', async () => {
    const edit = await get('/admin/pages/missing/edit');
    const update = await post('/admin/pages/missing', {
      title: 'x',
      slug: 'x',
      content: '',
      published: '0'
    });
    const remove = await post('/admin/pages/missing/delete', {});
    const one = await get('/admin/pages/missing');

    expect(edit.status).toBe(404);
    expect(update.status).toBe(404);
    expect(remove.status).toBe(404);
    expect(one.status).toBe(404);
    expect(await edit.text()).toContain('Not found');
  });

  it('GET /admin/pages lists the rows', async () => {
    await db.addOne('pages', {
      id: 'list-1',
      title: 'First listed',
      slug: 'first',
      content: 'c',
      published: '1',
      created: 'c',
      modified: 'm'
    });
    await db.addOne('pages', {
      id: 'list-2',
      title: 'Second listed',
      slug: 'second',
      content: 'c',
      published: '0',
      created: 'c',
      modified: 'm'
    });

    const response = await get('/admin/pages');
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(html).toContain('First listed');
    expect(html).toContain('Second listed');
    expect(html).toContain('action="/admin/pages/list-1/delete"');
  });

  describe('unique slug', () => {
    const pageData = (slug, title = 'Page') => ({
      title,
      slug,
      content: '',
      published: '0'
    });

    const addPage = (id, slug, title) =>
      db.addOne('pages', {
        id,
        title,
        slug,
        content: '',
        published: '0',
        created: 'c',
        modified: 'm'
      });

    // Manual stubs: the `jest` global is not injected in ESM mode.
    const restores = [];
    const stub = (target, name, impl) => {
      const original = target[name];

      restores.push(() => {
        target[name] = original;
      });
      target[name] = impl;
    };

    afterEach(() => {
      while (restores.length) {
        restores.pop()();
      }
    });

    it('rejects a second page with an existing slug', async () => {
      await post('/admin/pages/add', pageData('hello-world', 'First'));

      const response = await post(
        '/admin/pages/add',
        pageData('hello-world', 'Second')
      );
      const html = await response.text();

      expect(response.status).toBe(400);
      expect(html).toContain('is already used');
      expect(await allRows()).toHaveLength(1);
    });

    it('accepts two pages with different slugs', async () => {
      const first = await post('/admin/pages/add', pageData('alpha'));
      const second = await post('/admin/pages/add', pageData('beta'));

      expect(first.status).toBe(302);
      expect(second.status).toBe(302);
      expect(await allRows()).toHaveLength(2);
    });

    it('rejects an update that moves a page onto another page slug', async () => {
      await addPage('uniq-a', 'slug-a', 'A');
      await addPage('uniq-b', 'slug-b', 'B');

      const response = await post(
        '/admin/pages/uniq-b',
        pageData('slug-a', 'B renamed')
      );
      const html = await response.text();

      expect(response.status).toBe(400);
      expect(html).toContain('is already used');
      expect(html).toContain('action="/admin/pages/uniq-b"');

      const row = await db.getOne('pages', 'uniq-b');
      expect(row.title).toBe('B');
      expect(row.slug).toBe('slug-b');
    });

    it('allows an update that keeps the page own slug', async () => {
      await addPage('uniq-own', 'own-slug', 'Own');

      const response = await post(
        '/admin/pages/uniq-own',
        pageData('own-slug', 'Own edited')
      );

      expect(response.status).toBe(302);
      expect((await db.getOne('pages', 'uniq-own')).title).toBe('Own edited');
    });

    it('returns 400, not 500, when the database rejects a duplicate slug', async () => {
      await addPage('uniq-x', 'race-slug', 'X');

      // Skip the app-level check so the real UNIQUE index raises the error.
      stub(db, 'getOneBy', async () => undefined);

      const response = await post('/admin/pages/add', pageData('race-slug'));
      const html = await response.text();

      expect(response.status).toBe(400);
      expect(html).toContain('Slug (URL) is already used');
      expect(await allRows()).toHaveLength(1);
    });

    it('returns 400, not 500, when addOne throws a UNIQUE error (stubbed race)', async () => {
      stub(db, 'addOne', async () => {
        throw new Error('UNIQUE constraint failed: pages.slug');
      });

      const response = await post('/admin/pages/add', pageData('stub-race'));
      const html = await response.text();

      expect(response.status).toBe(400);
      expect(html).toContain('Slug (URL) is already used');
      expect(html).not.toContain('UNIQUE constraint failed');
    });

    it('returns 400, not 500, on update when the database rejects the slug', async () => {
      await addPage('uniq-r1', 'taken', 'R1');
      await addPage('uniq-r2', 'other', 'R2');

      stub(db, 'getOneBy', async () => undefined);

      const response = await post(
        '/admin/pages/uniq-r2',
        pageData('taken', 'R2 renamed')
      );
      const html = await response.text();

      expect(response.status).toBe(400);
      expect(html).toContain('is already used');
      expect(html).toContain('action="/admin/pages/uniq-r2"');
      expect((await db.getOne('pages', 'uniq-r2')).title).toBe('R2');
    });

    it('returns 500 for a non-unique database error', async () => {
      stub(db, 'addOne', async () => {
        throw new Error('disk I/O error');
      });

      const response = await post('/admin/pages/add', pageData('io-error'));

      expect(response.status).toBe(500);
    });
  });
});
