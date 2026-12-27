import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import start, { GENERIC_ERROR_MESSAGE } from './index.js';
import exampleTheme from '../example/theme/index.js';

const SECRET_DETAIL = 'db password is hunter2';

// Hand-written spy for console.error (existing tests do not use jest globals).
function spyError() {
  const calls = [];
  const saved = console.error;

  console.error = (...args) => calls.push(args);

  return {
    calls,
    restore: () => {
      console.error = saved;
    }
  };
}

describe('error page', () => {
  let tmpRoot;
  let started;
  let base;
  let savedNodeEnv;
  let errors;

  beforeAll(async () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'torque-error-page-'));
    errors = spyError();
    started = await start({
      port: '0',
      dbPath: path.join(tmpRoot, 'app.db'),
      theme: {
        ...exampleTheme,
        // First, so that the public /:slug route of the example theme does not
        // catch it.
        routes: [
          {
            method: 'get',
            path: '/boom',
            isPrivate: false,
            callback: () => {
              throw new Error(SECRET_DETAIL);
            }
          },
          ...exampleTheme.routes
        ]
      }
    });
    base = `http://127.0.0.1:${started.server.address().port}`;
  });

  beforeEach(() => {
    savedNodeEnv = process.env.NODE_ENV;
    errors.calls.length = 0;
  });

  afterEach(() => {
    if (savedNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = savedNodeEnv;
    }
  });

  afterAll(async () => {
    errors.restore();
    started.server.closeAllConnections();
    await new Promise(resolve => started.server.close(resolve));
    await started.db.close();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  const getPage = async (urlPath, nodeEnv) => {
    process.env.NODE_ENV = nodeEnv;

    const response = await fetch(`${base}${urlPath}`);

    return { status: response.status, body: await response.text() };
  };

  it('shows a generic message for a 500 in production and hides the error text', async () => {
    const { status, body } = await getPage('/boom', 'production');

    expect(status).toBe(500);
    expect(body).toContain(GENERIC_ERROR_MESSAGE);
    expect(body).not.toContain(SECRET_DETAIL);
    expect(body).not.toContain('hunter2');
    expect(body).not.toContain('Error:');
    expect(body).not.toContain('at ');
  });

  it('logs the full error on the server in production', async () => {
    await getPage('/boom', 'production');

    const logged = errors.calls.map(args => args.map(String).join(' '));

    expect(logged.some(line => line.includes('[error] GET /boom 500'))).toBe(
      true
    );
    expect(logged.some(line => line.includes(SECRET_DETAIL))).toBe(true);
  });

  it('keeps the error message and stack in development', async () => {
    const { status, body } = await getPage('/boom', 'development');

    expect(status).toBe(500);
    expect(body).toContain(SECRET_DETAIL);
    expect(body).not.toContain(GENERIC_ERROR_MESSAGE);
    expect(errors.calls).toHaveLength(0);
  });

  it('keeps 4xx messages in production (they are not server errors)', async () => {
    const { status, body } = await getPage('/no-such-page', 'production');

    expect(status).toBe(404);
    expect(body).toContain('Not Found');
    expect(body).not.toContain(GENERIC_ERROR_MESSAGE);
    expect(errors.calls).toHaveLength(0);
  });
});
