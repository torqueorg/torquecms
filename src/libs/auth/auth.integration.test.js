import fs from 'node:fs';
import { randomBytes, scryptSync } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import start from '../../index.js';
import exampleTheme from '../../../example/theme/index.js';

const ADMIN_EMAIL = 'admin@test.co';
const ADMIN_PASSWORD = 'correct-horse-battery';
const LOGIN_MESSAGE = 'Invalid email or password';
const LOCKED_MESSAGE = 'Too many attempts, try again later';

// A stored hash in the older format, made without the policy check.
function legacyScryptHash(plain) {
  const salt = randomBytes(16);
  const key = scryptSync(plain, salt, 64, { N: 16384, r: 8, p: 1 });

  return ['scrypt', 16384, 8, 1, salt.toString('hex'), key.toString('hex')].join(
    '$'
  );
}

describe('auth integration (start with a temp database)', () => {
  let tmpRoot;
  let started;
  let base;
  let db;
  let savedEnv;

  beforeAll(async () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'torque-auth-'));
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

  const get = (urlPath, cookie) =>
    fetch(`${base}${urlPath}`, {
      redirect: 'manual',
      headers: cookie ? { cookie } : {}
    });

  const post = (urlPath, body, cookie) =>
    fetch(`${base}${urlPath}`, {
      method: 'POST',
      redirect: 'manual',
      headers: cookie ? { cookie } : {},
      body
    });

  const loginUrlencoded = (email, password) =>
    post('/admin/auth/login', new URLSearchParams({ email, password }));

  const cookieOf = response => {
    const raw = response.headers
      .getSetCookie()
      .find(value => value.startsWith('ts='));

    return raw ? raw.split(';')[0] : null;
  };

  const sessionIdOf = cookie => {
    const value = decodeURIComponent(cookie.slice('ts='.length));

    return value.slice(2, value.lastIndexOf('.'));
  };

  const adminCookie = async () =>
    cookieOf(await loginUrlencoded(ADMIN_EMAIL, ADMIN_PASSWORD));

  it('login with the right password sets a signed HttpOnly SameSite=Lax cookie and redirects to /admin', async () => {
    const response = await loginUrlencoded(ADMIN_EMAIL, ADMIN_PASSWORD);
    const setCookie = response.headers.getSetCookie().join('\n');

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/admin');
    expect(setCookie).toMatch(/^ts=s%3A[0-9a-f]{64}\./m);
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/SameSite=Lax/);
    expect(setCookie).toMatch(/Max-Age=604800/);
    expect(setCookie).not.toMatch(/Secure/);
  });

  it('a legacy user with a short password (stored before the policy) can still log in', async () => {
    const legacyEmail = 'legacy-short@test.co';

    await db.addOne('user', {
      id: 'legacy-user',
      firstName: 'Legacy',
      lastName: '',
      email: legacyEmail,
      password: legacyScryptHash('abc'),
      recoveryToken: '',
      created: 'c',
      modified: 'm'
    });

    const response = await loginUrlencoded(legacyEmail, 'abc');

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/admin');
    expect(cookieOf(response)).not.toBeNull();
  });

  it('login with a password over 256 characters gets the generic failure', async () => {
    const response = await loginUrlencoded(
      'long-pw@test.co',
      'x1'.repeat(200) + 'y'
    );
    const html = await response.text();

    expect(response.status).toBe(401);
    expect(html).toContain(LOGIN_MESSAGE);
    expect(cookieOf(response)).toBeNull();
  });

  it('login with a password over 256 characters for the admin email gets the same generic failure', async () => {
    const response = await loginUrlencoded(ADMIN_EMAIL, 'y'.repeat(50000));
    const html = await response.text();

    expect(response.status).toBe(401);
    expect(html).toContain(LOGIN_MESSAGE);
    expect(cookieOf(response)).toBeNull();
  });

  it('wrong password returns 401 with the generic message and no cookie', async () => {
    const response = await loginUrlencoded('wrong-pw@test.co', 'nope-nope');
    const html = await response.text();

    expect(response.status).toBe(401);
    expect(html).toContain(LOGIN_MESSAGE);
    expect(cookieOf(response)).toBeNull();
  });

  it('unknown email returns the same status and message as a wrong password', async () => {
    const unknown = await loginUrlencoded('nobody@test.co', 'whatever-1');
    const wrong = await loginUrlencoded(ADMIN_EMAIL, 'not-the-password');

    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(await unknown.text()).toContain(LOGIN_MESSAGE);
    expect(await wrong.text()).toContain(LOGIN_MESSAGE);
    expect(cookieOf(unknown)).toBeNull();
  });

  it('the 6th attempt within the window returns 429', async () => {
    const email = 'ratelimit@test.co';

    for (let i = 0; i < 5; i++) {
      const response = await loginUrlencoded(email, 'bad-password');

      expect(response.status).toBe(401);
    }

    const blocked = await loginUrlencoded(email, 'bad-password');

    expect(blocked.status).toBe(429);
    expect(await blocked.text()).toContain(LOCKED_MESSAGE);
  });

  it('/admin and /admin/pages without a cookie redirect to login', async () => {
    for (const urlPath of ['/admin', '/admin/pages']) {
      const response = await get(urlPath);

      expect(response.status).toBe(302);
      expect(response.headers.get('location')).toBe('/admin/auth/login');
    }
  });

  it('an unsigned or wrongly signed cookie is rejected', async () => {
    const id = 'a'.repeat(64);

    for (const cookie of [`ts=${id}`, `ts=s%3A${id}.not-a-signature`]) {
      const response = await get('/admin', cookie);

      expect(response.status).toBe(302);
      expect(response.headers.get('location')).toBe('/admin/auth/login');
    }
  });

  it('an expired session is rejected and deleted', async () => {
    const cookie = await adminCookie();
    const id = sessionIdOf(cookie);

    expect(await db.getOne('auth', id)).toBeDefined();

    await db.updateOne('auth', id, {
      expire: new Date(Date.now() - 1000).toISOString()
    });

    const response = await get('/admin', cookie);

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/admin/auth/login');
    expect(await db.getOne('auth', id)).toBeUndefined();
  });

  it('POST logout deletes the session and the old cookie no longer works', async () => {
    const cookie = await adminCookie();

    expect((await get('/admin', cookie)).status).toBe(200);

    const response = await post('/admin/auth/logout', undefined, cookie);
    const setCookie = response.headers.getSetCookie().join('\n');

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/admin/auth/login');
    expect(setCookie).toMatch(/^ts=;/m);
    expect(setCookie).toMatch(/Expires=Thu, 01 Jan 1970/);
    expect(await db.getOne('auth', sessionIdOf(cookie))).toBeUndefined();

    const after = await get('/admin', cookie);

    expect(after.status).toBe(302);
    expect(after.headers.get('location')).toBe('/admin/auth/login');
  });

  it('GET logout shows a POST form, not an immediate logout', async () => {
    const cookie = await adminCookie();
    const response = await get('/admin/auth/logout', cookie);
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(html).toContain('method="post"');
    expect(html).toContain('action="/admin/auth/logout"');
  });

  it('/getUsers and the config routes need a login', async () => {
    const checks = [
      get('/getUsers'),
      get('/admin/modules/config'),
      post('/admin/modules/config', new URLSearchParams({ x: '1' })),
      post('/updateUsers', new URLSearchParams({ x: '1' }))
    ];

    for (const response of await Promise.all(checks)) {
      expect(response.status).toBe(302);
      expect(response.headers.get('location')).toBe('/admin/auth/login');
    }
  });

  it('/getUsers with a login never returns password or recoveryToken', async () => {
    const cookie = await adminCookie();
    const response = await get('/getUsers', cookie);
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(html).toContain(ADMIN_EMAIL);
    expect(html).not.toContain('scrypt$');
    expect(html).not.toContain('recoveryToken');
  });

  it('public registration and the generic CRUD for auth and user are 404', async () => {
    const cookie = await adminCookie();

    for (const urlPath of [
      '/admin/auth/registration',
      '/auth/registration',
      '/admin/user',
      '/admin/auth'
    ]) {
      expect((await get(urlPath)).status).toBe(404);
      expect((await get(urlPath, cookie)).status).toBe(404);
    }
  });

  it('the login page is public and the stub pages need a login', async () => {
    expect((await get('/admin/auth/login')).status).toBe(200);
    expect((await get('/admin/auth/forgot-password')).status).toBe(302);
    expect((await get('/admin/auth/password-recovery')).status).toBe(302);
  });

  it('login works with a multipart body', async () => {
    const form = new FormData();

    form.append('email', ADMIN_EMAIL);
    form.append('password', ADMIN_PASSWORD);

    const response = await post('/admin/auth/login', form);

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/admin');
    expect(cookieOf(response)).toMatch(/^ts=s%3A/);
  });
});
