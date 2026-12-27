import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import start from '../../index.js';
import exampleTheme from '../../../example/theme/index.js';

const ADMIN_EMAIL = 'pages@test.co';
const ADMIN_PASSWORD = 'correct-horse-battery';

// 1x1 PNG (valid bytes, so it passes the magic-byte check).
const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

describe('pages POC (start the app with a temp database)', () => {
  let tmpRoot;
  let started;
  let base;
  let db;
  let savedEnv;
  let cookie;

  beforeAll(async () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'torque-pages-'));
    savedEnv = {
      ADMIN_EMAIL: process.env.ADMIN_EMAIL,
      ADMIN_PASSWORD: process.env.ADMIN_PASSWORD
    };
    process.env.ADMIN_EMAIL = ADMIN_EMAIL;
    process.env.ADMIN_PASSWORD = ADMIN_PASSWORD;

    started = await start({
      port: '0',
      dbPath: path.join(tmpRoot, 'app.db'),
      theme: exampleTheme
    });
    db = started.db;
    base = `http://127.0.0.1:${started.server.address().port}`;

    const login = await fetch(`${base}/admin/auth/login`, {
      method: 'POST',
      redirect: 'manual',
      body: new URLSearchParams({
        email: ADMIN_EMAIL,
        password: ADMIN_PASSWORD
      })
    });
    const raw = login.headers
      .getSetCookie()
      .find(value => value.startsWith('ts='));

    cookie = raw.split(';')[0];
  });

  afterAll(async () => {
    started.server.closeAllConnections();
    await new Promise(resolve => started.server.close(resolve));
    await db.close();

    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }

    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  const get = (urlPath, withCookie = true) =>
    fetch(`${base}${urlPath}`, {
      redirect: 'manual',
      headers: withCookie ? { cookie } : {}
    });

  // Keys with an undefined value are left out, as a browser leaves out an
  // unchecked checkbox. A draft is posted with published undefined.
  const postForm = (urlPath, data) =>
    fetch(`${base}${urlPath}`, {
      method: 'POST',
      redirect: 'manual',
      headers: { cookie },
      body: new URLSearchParams(
        Object.entries(data).filter(([, value]) => value !== undefined)
      )
    });

  const pageFields = (overrides = {}) => ({
    title: 'Page',
    slug: '',
    content: '<p>Body</p>',
    published: '1',
    ...overrides
  });

  const allPages = () => db.get('pages');

  beforeEach(async () => {
    for (const row of await allPages()) {
      await db.removeOne('pages', row.id);
    }
  });

  describe('slug', () => {
    it('generates the slug from the title when it is left empty', async () => {
      const response = await postForm(
        '/admin/pages/add',
        pageFields({ title: 'Привіт, світе!' })
      );

      expect(response.status).toBe(302);
      expect((await allPages())[0].slug).toBe('pryvit-svite');
    });

    it('adds a suffix when two pages get the same generated slug', async () => {
      await postForm('/admin/pages/add', pageFields({ title: 'Same Title' }));
      await postForm('/admin/pages/add', pageFields({ title: 'Same Title' }));

      const slugs = (await allPages()).map(row => row.slug).sort();

      expect(slugs).toEqual(['same-title', 'same-title-2']);
    });

    it('still rejects a typed duplicate slug with 400', async () => {
      await postForm(
        '/admin/pages/add',
        pageFields({ title: 'One', slug: 'typed' })
      );

      const response = await postForm(
        '/admin/pages/add',
        pageFields({ title: 'Two', slug: 'typed' })
      );
      const html = await response.text();

      expect(response.status).toBe(400);
      expect(html).toContain('is already used');
      expect(await allPages()).toHaveLength(1);
    });

    it('rejects a typed invalid slug with 400', async () => {
      const response = await postForm(
        '/admin/pages/add',
        pageFields({ title: 'Bad', slug: 'Not Valid' })
      );

      expect(response.status).toBe(400);
      expect(await response.text()).toContain('Slug (URL) is invalid');
    });

    it('generates a slug on update when the slug is cleared, and keeps it otherwise', async () => {
      await db.addOne('pages', {
        id: 'upd-1',
        title: 'Old title',
        slug: 'kept-slug',
        content: '',
        published: '0',
        created: 'c',
        modified: 'm'
      });

      await postForm(
        '/admin/pages/upd-1',
        pageFields({ title: 'New title', slug: 'kept-slug' })
      );
      expect((await db.getOne('pages', 'upd-1')).slug).toBe('kept-slug');

      await postForm(
        '/admin/pages/upd-1',
        pageFields({ title: 'New title', slug: '' })
      );
      expect((await db.getOne('pages', 'upd-1')).slug).toBe('new-title');
    });
  });

  describe('sanitize', () => {
    it('removes unsafe markup from content on save', async () => {
      await postForm(
        '/admin/pages/add',
        pageFields({
          title: 'Unsafe',
          content:
            '<script>alert(1)</script><p onclick="x()">Safe <b>text</b></p>' +
            '<img src="x" onerror="alert(2)"><a href="javascript:alert(3)">link</a>'
        })
      );

      const row = (await allPages())[0];

      expect(row.content).not.toContain('<script');
      expect(row.content).not.toContain('onclick');
      expect(row.content).not.toContain('onerror');
      expect(row.content).not.toContain('javascript:');
      expect(row.content).toContain('<b>text</b>');
    });
  });

  describe('uploads', () => {
    const uploadForm = (bytes, name, withCookie) => {
      const body = new FormData();

      body.append('file', new Blob([bytes], { type: 'image/png' }), name);

      return fetch(`${base}/admin/uploads`, {
        method: 'POST',
        redirect: 'manual',
        headers: withCookie ? { cookie } : {},
        body
      });
    };

    it('needs a login', async () => {
      const response = await uploadForm(PNG_BYTES, 'a.png', false);

      expect(response.status).toBe(302);
      expect(response.headers.get('location')).toBe('/admin/auth/login');
    });

    it('stores a real png and serves it with nosniff', async () => {
      const response = await uploadForm(PNG_BYTES, 'pic.png', true);
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.url).toMatch(/^\/uploads\/[0-9a-f-]{36}\.png$/);

      const served = await get(json.url, false);

      expect(served.status).toBe(200);
      expect(served.headers.get('x-content-type-options')).toBe('nosniff');
      expect(Buffer.from(await served.arrayBuffer()).equals(PNG_BYTES)).toBe(
        true
      );
    });

    it('rejects a fake png (text) with 400', async () => {
      const response = await uploadForm(
        Buffer.from('not an image'),
        'fake.png',
        true
      );

      expect(response.status).toBe(400);
      expect((await response.json()).error).toBeTruthy();
    });

    it('does not serve dotfiles from the uploads folder', async () => {
      const response = await get('/uploads/.env', false);

      expect(response.status).toBe(404);
    });
  });

  describe('admin and public pages', () => {
    it('shows a Pages link in the admin navbar', async () => {
      const response = await get('/admin/pages');
      const html = await response.text();

      expect(response.status).toBe(200);
      expect(html).toContain('href="/admin/pages"');
      expect(html).toMatch(/nav-link active" href="\/admin\/pages"/);
    });

    it('renders the rich text editor and the upload script on the add form', async () => {
      const response = await get('/admin/pages/add');
      const html = await response.text();

      expect(html).toContain('id="editor-content"');
      expect(html).toContain('/vendor/quill/quill.js');
      expect(html).toContain('/js/adminForm.js');
      expect(html).toContain('Leave empty to generate from the title');
      expect(html).not.toMatch(/name="slug"[^>]*required/);
    });

    it('lists only published pages on / and escapes titles', async () => {
      await postForm(
        '/admin/pages/add',
        pageFields({
          title: '<b>Bad</b> & co',
          slug: 'escaped-title',
          published: '1'
        })
      );
      await postForm(
        '/admin/pages/add',
        pageFields({
          title: 'Secret draft',
          slug: 'secret-draft',
          published: undefined
        })
      );

      const html = await (await get('/', false)).text();

      expect(html).toContain('href="/escaped-title/"');
      expect(html).toContain('&lt;b&gt;Bad&lt;/b&gt; &amp; co');
      expect(html).not.toContain('<b>Bad</b>');
      expect(html).not.toContain('Secret draft');
      expect(html).not.toContain('secret-draft');
    });

    it('shows a note when there are no published pages', async () => {
      const html = await (await get('/', false)).text();

      expect(html).toContain('No pages yet.');
    });

    it('serves a published page at /:slug and 404s for drafts and unknown slugs', async () => {
      await postForm(
        '/admin/pages/add',
        pageFields({
          title: 'Public one',
          slug: 'public-one',
          content: '<p>Hello <em>readers</em></p>',
          published: '1'
        })
      );
      await postForm(
        '/admin/pages/add',
        pageFields({
          title: 'Hidden',
          slug: 'hidden-one',
          published: undefined
        })
      );

      const ok = await get('/public-one/', false);
      const body = await ok.text();

      expect(ok.status).toBe(200);
      expect(body).toContain('<em>readers</em>');
      expect((await get('/public-one', false)).status).toBe(200);
      expect((await get('/hidden-one/', false)).status).toBe(404);
      expect((await get('/no-such-page/', false)).status).toBe(404);
    });

    it('does not let /:slug shadow static files or app routes', async () => {
      expect((await get('/styles/style.css', false)).status).toBe(200);
      expect((await get('/manifest.json', false)).status).toBe(200);
      expect((await get('/vendor/quill/quill.js', false)).status).toBe(200);
      expect((await get('/vendor/quill/quill.snow.css', false)).status).toBe(
        200
      );
      expect((await get('/vendor/quill/package.json', false)).status).toBe(404);
      expect((await get('/js/adminForm.js', false)).status).toBe(200);
      expect((await get('/admin', false)).status).toBe(302);
    });

    it('adds a Pages link to the public navbar only for a logged-in visitor', async () => {
      await postForm(
        '/admin/pages/add',
        pageFields({ title: 'Nav check', slug: 'nav-check', published: '1' })
      );

      const anonymous = await (await get('/nav-check/', false)).text();
      const loggedIn = await (await get('/nav-check/')).text();

      expect(anonymous).not.toContain('href="/admin/pages"');
      expect(loggedIn).toContain('href="/admin/pages"');
    });

    it('shows a View link for rows with a slug in the admin list', async () => {
      await postForm(
        '/admin/pages/add',
        pageFields({ title: 'View me', slug: 'view-me', published: '1' })
      );

      const html = await (await get('/admin/pages')).text();

      expect(html).toContain('href="/view-me/"');
      expect(html).toContain('target="_blank"');
    });
  });
});
