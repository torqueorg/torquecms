import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import expressLayouts from 'express-ejs-layouts';
import Sqlite from '../db/sqlite.js';
import crud from './index.js';
import pagesTables from '../../../example/theme/modules/pages/dbTables.js';

const dbPath = path.join(import.meta.dirname, `onchange-test-${Date.now()}.db`);

// Small spy: records calls and runs impl. Keeps the test free of runner imports.
function fakeFn(impl = () => {}) {
  const fn = (...args) => {
    fn.calls.push(args);
    return fn.impl(...args);
  };

  fn.calls = [];
  fn.impl = impl;

  return fn;
}

// Replaces console.error for one test and returns the logged calls.
function captureErrors() {
  const original = console.error;
  const logged = [];

  console.error = (...args) => logged.push(args);

  return { logged, restore: () => (console.error = original) };
}
const themeViews = path.join(
  import.meta.dirname,
  '../../../example/theme/views'
);

describe('crud onChange hook', () => {
  let db;
  let server;
  let base;
  let hook;
  let dbTable;

  const post = (urlPath, data) =>
    fetch(`${base}${urlPath}`, {
      method: 'POST',
      redirect: 'manual',
      body: new URLSearchParams(data)
    });

  const allRows = () => db.get('pages');

  const startServer = async () => {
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
  };

  const stopServer = async () => {
    if (server) {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
      server = undefined;
    }
  };

  beforeAll(async () => {
    hook = fakeFn();
    dbTable = {
      name: 'pages',
      fields: [...crud.fields, ...pagesTables[0].fields],
      onChange: hook
    };
    db = new Sqlite(dbPath, [dbTable]);
    await db.ready;
    await startServer();
  });

  afterAll(async () => {
    await stopServer();

    if (db) {
      await db.close();
    }

    if (fs.existsSync(dbPath)) {
      fs.unlinkSync(dbPath);
    }
  });

  beforeEach(async () => {
    hook.calls.length = 0;
    hook.impl = () => {};
    dbTable.onChange = hook;

    for (const row of await allRows()) {
      await db.removeOne('pages', row.id);
    }
  });

  it('calls onChange with add, update and remove after each successful write', async () => {
    const add = await post('/admin/pages/add', {
      title: 'Hook',
      slug: 'hook-page',
      content: '',
      published: '1'
    });

    expect(add.status).toBe(302);
    const [row] = await allRows();
    expect(hook.calls.at(-1)[0]).toEqual({
      table: 'pages',
      action: 'add',
      id: row.id
    });

    const update = await post(`/admin/pages/${row.id}`, {
      title: 'Hook changed',
      slug: 'hook-page',
      content: '',
      published: '1'
    });

    expect(update.status).toBe(302);
    expect(hook.calls.at(-1)[0]).toEqual({
      table: 'pages',
      action: 'update',
      id: row.id
    });

    const remove = await post(`/admin/pages/${row.id}/delete`, {});

    expect(remove.status).toBe(302);
    expect(hook.calls.at(-1)[0]).toEqual({
      table: 'pages',
      action: 'remove',
      id: row.id
    });
    expect(hook.calls).toHaveLength(3);
  });

  it('does not call onChange when validation fails', async () => {
    const response = await post('/admin/pages/add', {
      title: 'Bad',
      slug: 'Not Valid',
      content: '',
      published: '0'
    });

    expect(response.status).toBe(400);
    expect(hook.calls).toHaveLength(0);
  });

  it('does not call onChange for a missing row', async () => {
    const response = await post('/admin/pages/no-such-id/delete', {});

    expect(response.status).toBe(404);
    expect(hook.calls).toHaveLength(0);
  });

  it('keeps the response when the hook throws synchronously', async () => {
    hook.impl = () => {
      throw new Error('hook broke');
    };
    const errors = captureErrors();

    try {
      const response = await post('/admin/pages/add', {
        title: 'Throws',
        slug: 'throws-sync',
        content: '',
        published: '1'
      });

      expect(response.status).toBe(302);
      expect(response.headers.get('location')).toBe('/admin/pages');
      expect(await allRows()).toHaveLength(1);
      expect(errors.logged.length).toBeGreaterThan(0);
    } finally {
      errors.restore();
    }
  });

  it('keeps the response when the hook returns a rejected promise', async () => {
    hook.impl = () => Promise.reject(new Error('async broke'));
    const errors = captureErrors();

    try {
      const response = await post('/admin/pages/add', {
        title: 'Rejects',
        slug: 'rejects-async',
        content: '',
        published: '1'
      });

      expect(response.status).toBe(302);
      expect(await allRows()).toHaveLength(1);

      // Let the rejection reach the catch handler.
      await new Promise(resolve => setTimeout(resolve, 10));
      expect(errors.logged.length).toBeGreaterThan(0);
    } finally {
      errors.restore();
    }
  });
});
