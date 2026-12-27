import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadSecret, SECRET_FILE } from './secret.js';

describe('loadSecret', () => {
  let tmpRoot;
  let dbPath;
  let savedEnv;

  beforeEach(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'torque-secret-'));
    dbPath = path.join(tmpRoot, 'app.db');
    savedEnv = process.env.TORQUE_SECRET;
    delete process.env.TORQUE_SECRET;
  });

  afterEach(() => {
    if (savedEnv === undefined) {
      delete process.env.TORQUE_SECRET;
    } else {
      process.env.TORQUE_SECRET = savedEnv;
    }

    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('uses options.secret first', () => {
    process.env.TORQUE_SECRET = 'from-env';

    expect(loadSecret({ secret: 'from-options', dbPath })).toBe('from-options');
    expect(fs.existsSync(path.join(tmpRoot, SECRET_FILE))).toBe(false);
  });

  it('uses TORQUE_SECRET when no option is given', () => {
    process.env.TORQUE_SECRET = 'from-env';

    expect(loadSecret({ dbPath })).toBe('from-env');
    expect(fs.existsSync(path.join(tmpRoot, SECRET_FILE))).toBe(false);
  });

  it('creates the secret file with mode 600 and reuses it', () => {
    const first = loadSecret({ dbPath });
    const file = path.join(tmpRoot, SECRET_FILE);

    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);

    const second = loadSecret({ dbPath });

    expect(second).toBe(first);
  });

  it('rejects a secret file with invalid content', () => {
    fs.writeFileSync(path.join(tmpRoot, SECRET_FILE), 'short\n');

    expect(() => loadSecret({ dbPath })).toThrow(/Invalid cookie secret file/);
  });

  it('throws when there is no secret source at all', () => {
    expect(() => loadSecret({})).toThrow();
  });
});
