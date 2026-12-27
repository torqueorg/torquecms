import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const BIN = path.resolve(import.meta.dirname, '../../bin/torquecms.js');
const EXAMPLE_THEME = path.resolve(
  import.meta.dirname,
  '../../example/theme/index.js'
);
const PACKAGE_VERSION = JSON.parse(
  fs.readFileSync(
    path.resolve(import.meta.dirname, '../../package.json'),
    'utf8'
  )
).version;

const ADMIN_EMAIL = 'bin-admin@test.co';
const ADMIN_PASSWORD = 'correct-horse-battery';

let tmpRoot;

beforeAll(() => {
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'torque-bin-'));
});

afterAll(() => {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

// The child gets only the variables it needs, not the developer's shell
// environment. Its cwd is a temp folder, so no .env file from the repo is read.
const childEnv = extra => ({
  PATH: process.env.PATH,
  TORQUE_DATA_DIR: path.join(
    tmpRoot,
    `data-${Math.random().toString(36).slice(2)}`
  ),
  ...extra
});

function run(args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [BIN, ...args], {
      env: childEnv(env),
      cwd: tmpRoot
    });
    let stdout = '';
    let stderr = '';

    child.stdout.on('data', chunk => (stdout += chunk));
    child.stderr.on('data', chunk => (stderr += chunk));
    child.on('error', reject);
    child.on('exit', code => resolve({ code, stdout, stderr }));
  });
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();

    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();

      server.close(() => resolve(port));
    });
  });
}

// Starts the bin and resolves once it prints the listening line.
function startBin(env, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [BIN, ...args], {
      env: childEnv(env),
      cwd: tmpRoot
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`server did not start. stderr: ${stderr}`));
    }, 20000);

    child.stdout.on('data', chunk => {
      stdout += chunk;

      if (stdout.includes('listening on')) {
        clearTimeout(timer);
        resolve({
          child,
          stdout: () => stdout,
          stderr: () => stderr
        });
      }
    });
    child.stderr.on('data', chunk => (stderr += chunk));
    child.on('error', reject);
    child.on('exit', code => {
      clearTimeout(timer);
      reject(new Error(`exited early with ${code}: ${stderr}`));
    });
  });
}

function waitForExit(child) {
  return new Promise(resolve => {
    child.on('exit', (code, signal) => resolve({ code, signal }));
  });
}

describe('bin/torquecms.js', () => {
  it('prints usage for --help and exits 0 without reading config', async () => {
    const result = await run(['--help'], { PORT: 'not-a-port' });

    expect(result.code).toBe(0);
    expect(result.stdout).toContain('Usage: torquecms');
    expect(result.stdout).toContain('--theme');
    expect(result.stderr).toBe('');
  });

  it('accepts -h as --help', async () => {
    const result = await run(['-h'], {});

    expect(result.code).toBe(0);
    expect(result.stdout).toContain('Usage: torquecms');
  });

  it('prints the package version for --version and exits 0', async () => {
    const result = await run(['--version'], {});

    expect(result.code).toBe(0);
    expect(result.stdout.trim()).toBe(PACKAGE_VERSION);
  });

  it('accepts -v as --version', async () => {
    const result = await run(['-v'], {});

    expect(result.code).toBe(0);
    expect(result.stdout.trim()).toBe(PACKAGE_VERSION);
  });

  it('exits 2 on an unknown option', async () => {
    const result = await run(['--bogus'], {});

    expect(result.code).toBe(2);
    expect(result.stderr).toContain('unknown option: --bogus');
  });

  it('exits 2 when --theme has no value', async () => {
    const result = await run(['--theme'], {});

    expect(result.code).toBe(2);
    expect(result.stderr).toContain('--theme needs a value');
  });

  it('exits 1 with every config problem listed', async () => {
    const result = await run([], { PORT: '99999', HOST: 'bad host' });

    expect(result.code).toBe(1);
    expect(result.stderr).toContain('Invalid configuration:');
    expect(result.stderr).toContain('PORT must be an integer from 1 to 65535');
    expect(result.stderr).toContain('HOST must be an IP address or host name');
    expect(result.stdout).not.toContain('listening');
  });

  it('exits 1 with a clear message when no theme is given', async () => {
    const result = await run([], { PORT: '3000' });

    expect(result.code).toBe(1);
    expect(result.stderr).toContain('no theme. Set --theme');
  });

  it('exits 1 when the theme file does not exist', async () => {
    const result = await run(['--theme', './missing-theme.js'], {});

    expect(result.code).toBe(1);
    expect(result.stderr).toContain('theme file not found');
  });

  it('exits 1 when the theme default export is not an object', async () => {
    const themeFile = path.join(tmpRoot, 'bad-theme.mjs');

    fs.writeFileSync(themeFile, 'export default 42;\n');

    const result = await run(['--theme', themeFile], {});

    expect(result.code).toBe(1);
    expect(result.stderr).toContain('is not valid');
    expect(result.stderr).toContain('default export must be a theme object');
  });

  it('exits 1 with the message when a theme module cannot be loaded', async () => {
    const result = await run(['--theme', 'no-such-torque-theme-package'], {});

    expect(result.code).toBe(1);
    expect(result.stderr).toContain(
      'cannot load theme no-such-torque-theme-package'
    );
  });

  describe('graceful shutdown', () => {
    const serverEnv = async () => ({
      NODE_ENV: 'production',
      PORT: String(await freePort()),
      HOST: '127.0.0.1',
      ADMIN_EMAIL,
      ADMIN_PASSWORD,
      TORQUE_DATA_DIR: path.join(tmpRoot, `shutdown-${Date.now()}`)
    });

    it.each(['SIGTERM', 'SIGINT'])(
      'serves requests, then exits 0 on %s and closes the port',
      async signal => {
        const env = await serverEnv();
        const url = `http://127.0.0.1:${env.PORT}/admin/auth/login`;
        const server = await startBin(env, ['--theme', EXAMPLE_THEME]);

        const before = await fetch(url);

        expect(before.status).toBe(200);

        const exited = waitForExit(server.child);

        server.child.kill(signal);

        const { code, signal: exitSignal } = await exited;

        expect(exitSignal).toBeNull();
        expect(code).toBe(0);
        expect(server.stdout()).toContain('shutdown complete');
        expect(server.stdout()).toContain(`${signal} received`);

        await expect(fetch(url)).rejects.toThrow();
      },
      30000
    );

    it('loads the theme from TORQUE_THEME when --theme is absent', async () => {
      const env = { ...(await serverEnv()), TORQUE_THEME: EXAMPLE_THEME };
      const server = await startBin(env, []);
      const exited = waitForExit(server.child);

      server.child.kill('SIGTERM');

      expect((await exited).code).toBe(0);
    }, 30000);
  });
});
