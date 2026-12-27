import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import start from '../../index.js';
import exampleTheme from '../../../example/theme/index.js';

const ADMIN_EMAIL = 'csrf-admin@test.co';
const ADMIN_PASSWORD = 'correct-horse-battery';
const LOGIN_MESSAGE = 'Invalid email or password';

// Hand-written spy for console.warn (existing tests do not use jest globals).
function silenceWarn() {
  const calls = [];
  const saved = console.warn;

  console.warn = (...args) => calls.push(args.join(' '));

  return {
    calls,
    restore: () => {
      console.warn = saved;
    }
  };
}

describe('csrf integration (start with a temp database)', () => {
  let tmpRoot;
  let savedEnv;
  let defended;
  let open;

  const startApp = (name, extra = {}) =>
    start({
      port: '0',
      dbPath: path.join(tmpRoot, `${name}.db`),
      theme: exampleTheme,
      ...extra
    });

  const urlOf = started => `http://127.0.0.1:${started.server.address().port}`;

  const loginBody = () =>
    new URLSearchParams({ email: ADMIN_EMAIL, password: 'wrong-password' });

  beforeAll(async () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'torque-csrf-'));
    savedEnv = {
      ADMIN_EMAIL: process.env.ADMIN_EMAIL,
      ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
      TORQUE_ALLOWED_ORIGINS: process.env.TORQUE_ALLOWED_ORIGINS
    };
    process.env.ADMIN_EMAIL = ADMIN_EMAIL;
    process.env.ADMIN_PASSWORD = ADMIN_PASSWORD;
    delete process.env.TORQUE_ALLOWED_ORIGINS;

    defended = await startApp('defended');
    open = await startApp('open', { csrf: false });
  });

  afterAll(async () => {
    for (const started of [defended, open]) {
      started.server.closeAllConnections();
      await new Promise(resolve => started.server.close(resolve));
      await started.db.close();
    }

    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }

    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('a cross-origin POST /admin/auth/login is blocked with 403 and never reaches the handler', async () => {
    const base = urlOf(defended);
    const warn = silenceWarn();

    try {
      const response = await fetch(`${base}/admin/auth/login`, {
        method: 'POST',
        redirect: 'manual',
        headers: { origin: 'http://evil.example' },
        body: loginBody()
      });
      const html = await response.text();

      expect(response.status).toBe(403);
      expect(html).toContain('Forbidden: cross-site request blocked');
      expect(html).not.toContain(LOGIN_MESSAGE);
      expect(response.headers.getSetCookie()).toEqual([]);
      expect(warn.calls.some(line => line.includes('origin mismatch'))).toBe(
        true
      );
    } finally {
      warn.restore();
    }
  });

  it('a cross-site POST with Sec-Fetch-Site is blocked with 403', async () => {
    const response = await fetch(`${urlOf(defended)}/admin/auth/login`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'sec-fetch-site': 'cross-site' },
      body: loginBody()
    });

    expect(response.status).toBe(403);
  });

  it('a same-origin POST reaches the login handler', async () => {
    const base = urlOf(defended);
    const response = await fetch(`${base}/admin/auth/login`, {
      method: 'POST',
      redirect: 'manual',
      headers: { origin: base },
      body: loginBody()
    });

    // The handler ran: wrong password gives its own 401 page.
    expect(response.status).toBe(401);
    expect(await response.text()).toContain(LOGIN_MESSAGE);
  });

  it('a POST with no browser headers (curl style) reaches the handler', async () => {
    const response = await fetch(`${urlOf(defended)}/admin/auth/login`, {
      method: 'POST',
      redirect: 'manual',
      body: loginBody()
    });

    expect(response.status).toBe(401);
  });

  it('a JSON-style request gets a JSON 403 body', async () => {
    const response = await fetch(`${urlOf(defended)}/admin/auth/logout`, {
      method: 'POST',
      redirect: 'manual',
      headers: {
        origin: 'http://evil.example',
        accept: 'application/json'
      }
    });

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'Forbidden' });
  });

  it('csrf: false turns the check off', async () => {
    const response = await fetch(`${urlOf(open)}/admin/auth/login`, {
      method: 'POST',
      redirect: 'manual',
      headers: { origin: 'http://evil.example' },
      body: loginBody()
    });

    expect(response.status).toBe(401);
  });
});
