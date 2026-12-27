import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import start from '../../index.js';
import exampleTheme from '../../../example/theme/index.js';
import { loadConfig } from './index.js';

// Hand-written spy for console.log (existing tests do not use jest globals).
function silenceLog() {
  const saved = console.log;

  console.log = () => {};

  return () => {
    console.log = saved;
  };
}

describe('start() with a loaded config', () => {
  let tmpRoot;
  let savedSecret;
  let restoreLog;
  const started = [];

  beforeEach(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'torque-start-config-'));
    savedSecret = process.env.TORQUE_SECRET;
    delete process.env.TORQUE_SECRET;
    restoreLog = silenceLog();
  });

  afterEach(async () => {
    restoreLog();

    while (started.length) {
      const { server, db } = started.pop();

      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
      await db.close();
    }

    if (savedSecret !== undefined) {
      process.env.TORQUE_SECRET = savedSecret;
    }

    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  const env = extra => ({
    TORQUE_DATA_DIR: path.join(tmpRoot, 'data'),
    ADMIN_EMAIL: 'owner@test.co',
    ADMIN_PASSWORD: 'correct-horse-battery',
    ...extra
  });

  it('takes trust proxy, host, DB path and the secret file from the config', async () => {
    const config = loadConfig(
      env({ TORQUE_TRUST_PROXY: '1', HOST: '127.0.0.1' })
    );
    const result = await start({ config, port: '0', theme: exampleTheme });

    started.push(result);

    expect(result.app.get('trust proxy')).toBe(1);
    expect(result.server.address().address).toBe('127.0.0.1');
    expect(result.db.pathToDb).toBe(config.dbPath);
    expect(fs.existsSync(path.join(config.dataDir, '.torque-secret'))).toBe(
      true
    );
    expect(fs.existsSync(path.join(config.dataDir, 'uploads'))).toBe(true);
  });

  it('creates the first admin from the config values', async () => {
    const config = loadConfig(env());
    const result = await start({ config, port: '0', theme: exampleTheme });

    started.push(result);

    const users = await result.db.get('user');

    expect(users.map(user => user.email)).toEqual(['owner@test.co']);
  });

  it('keeps the library defaults when no config is given', async () => {
    const result = await start({
      port: '0',
      dbPath: path.join(tmpRoot, 'lib.db'),
      theme: exampleTheme
    });

    started.push(result);

    expect(result.app.get('trust proxy')).toBe(false);
    expect(result.db.pathToDb).toBe(path.join(tmpRoot, 'lib.db'));
  });
});
