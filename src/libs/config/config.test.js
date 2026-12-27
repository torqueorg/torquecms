import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig, ConfigError } from './index.js';

describe('loadConfig', () => {
  let tmpRoot;
  let dataDir;

  beforeEach(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'torque-config-'));
    dataDir = path.join(tmpRoot, 'data');
  });

  afterEach(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  const env = (extra = {}) => ({ TORQUE_DATA_DIR: dataDir, ...extra });

  // Returns the ConfigError problems, or fails the test if no error is thrown.
  const problemsOf = input => {
    try {
      loadConfig(input);
    } catch (err) {
      expect(err).toBeInstanceOf(ConfigError);
      return err.problems;
    }

    throw new Error('expected ConfigError');
  };

  it('uses the documented defaults', () => {
    const config = loadConfig(env());

    expect(config.nodeEnv).toBe('development');
    expect(config.isProduction).toBe(false);
    expect(config.port).toBe(3000);
    expect(config.host).toBe('127.0.0.1');
    expect(config.trustProxy).toBe(false);
    expect(config.dataDir).toBe(dataDir);
    expect(config.dbPath).toBe(path.join(dataDir, 'torque.db'));
    expect(config.uploadsDir).toBe(path.join(dataDir, 'uploads'));
    expect(config.secret).toBeUndefined();
    expect(config.secretFile).toBe(path.join(dataDir, '.torque-secret'));
    expect(config.allowedOrigins).toEqual([]);
    expect(config.siteTitle).toBe('TorqueCMS');
    expect(config.adminEmail).toBeUndefined();
    expect(config.adminPassword).toBeUndefined();
  });

  it('defaults the data dir to <cwd>/data', () => {
    const savedCwd = process.cwd;

    process.cwd = () => tmpRoot;

    try {
      const config = loadConfig({});

      expect(config.dataDir).toBe(path.join(tmpRoot, 'data'));
      expect(config.dbPath).toBe(path.join(tmpRoot, 'data', 'torque.db'));
    } finally {
      process.cwd = savedCwd;
    }
  });

  it('defaults the host to loopback in production too', () => {
    const config = loadConfig(env({ NODE_ENV: 'production' }));

    expect(config.isProduction).toBe(true);
    expect(config.host).toBe('127.0.0.1');
  });

  it('accepts an explicit all-interfaces host', () => {
    expect(loadConfig(env({ HOST: '0.0.0.0' })).host).toBe('0.0.0.0');
  });

  it('treats empty values as unset', () => {
    const config = loadConfig(env({ PORT: '', HOST: '  ', DB_PATH: '' }));

    expect(config.port).toBe(3000);
    expect(config.host).toBe('127.0.0.1');
    expect(config.dbPath).toBe(path.join(dataDir, 'torque.db'));
  });

  it('creates a missing data dir with mode 700', () => {
    expect(fs.existsSync(dataDir)).toBe(false);

    loadConfig(env());

    expect(fs.statSync(dataDir).isDirectory()).toBe(true);
    expect(fs.statSync(dataDir).mode & 0o777).toBe(0o700);
  });

  it('reuses an existing data dir', () => {
    fs.mkdirSync(dataDir);
    fs.writeFileSync(path.join(dataDir, 'keep.txt'), 'x');

    loadConfig(env());

    expect(fs.readFileSync(path.join(dataDir, 'keep.txt'), 'utf8')).toBe('x');
  });

  it('does not create the data dir when the config is invalid', () => {
    expect(() => loadConfig(env({ PORT: 'abc' }))).toThrow(ConfigError);
    expect(fs.existsSync(dataDir)).toBe(false);
  });

  it('returns a frozen config', () => {
    const config = loadConfig(
      env({ TORQUE_ALLOWED_ORIGINS: 'https://a.test' })
    );

    expect(Object.isFrozen(config)).toBe(true);
    expect(Object.isFrozen(config.allowedOrigins)).toBe(true);
  });

  it('lets overrides win over env', () => {
    const config = loadConfig(env({ PORT: '3000' }), { PORT: '4000' });

    expect(config.port).toBe(4000);
  });

  describe('PORT', () => {
    it.each(['1', '80', '65535'])('accepts %s', value => {
      expect(loadConfig(env({ PORT: value })).port).toBe(Number(value));
    });

    it.each(['abc', '0', '65536', '1.5', '-1', '3000x'])(
      'rejects %s',
      value => {
        const problems = problemsOf(env({ PORT: value }));

        expect(problems.join('\n')).toMatch(
          /PORT must be an integer from 1 to 65535/
        );
      }
    );
  });

  describe('NODE_ENV', () => {
    it('rejects an unknown value', () => {
      const problems = problemsOf(env({ NODE_ENV: 'staging' }));

      expect(problems.join('\n')).toMatch(/NODE_ENV must be one of/);
    });
  });

  describe('HOST', () => {
    it('rejects a value with spaces or slashes', () => {
      const problems = problemsOf(env({ HOST: 'bad host/x' }));

      expect(problems.join('\n')).toMatch(
        /HOST must be an IP address or host name/
      );
    });

    it('accepts an IPv6 address', () => {
      expect(loadConfig(env({ HOST: '::1' })).host).toBe('::1');
    });
  });

  describe('TORQUE_TRUST_PROXY', () => {
    it.each([
      [undefined, false],
      ['', false],
      ['0', false],
      ['1', 1],
      ['2', 2],
      ['12', 12]
    ])('parses %p as %p', (value, expected) => {
      expect(loadConfig(env({ TORQUE_TRUST_PROXY: value })).trustProxy).toBe(
        expected
      );
    });

    it.each(['true', 'yes', '-1', '1.5'])('rejects %s', value => {
      const problems = problemsOf(env({ TORQUE_TRUST_PROXY: value }));

      expect(problems.join('\n')).toMatch(
        /TORQUE_TRUST_PROXY must be 0 \(off\)/
      );
    });
  });

  describe('TORQUE_ALLOWED_ORIGINS', () => {
    it('parses a comma list into normalized origins', () => {
      const config = loadConfig(
        env({
          TORQUE_ALLOWED_ORIGINS:
            ' https://a.test , http://b.test:8080/x, https://a.test'
        })
      );

      expect(config.allowedOrigins).toEqual([
        'https://a.test',
        'http://b.test:8080'
      ]);
    });

    it('rejects a non-http origin and names it', () => {
      const problems = problemsOf(
        env({ TORQUE_ALLOWED_ORIGINS: 'https://ok.test,ftp://bad.test' })
      );

      expect(problems.join('\n')).toMatch(/invalid entry "ftp:\/\/bad.test"/);
    });
  });

  describe('TORQUE_SECRET', () => {
    it('accepts a secret of 32 characters or more', () => {
      const secret = 'x'.repeat(32);

      expect(loadConfig(env({ TORQUE_SECRET: secret })).secret).toBe(secret);
    });

    it('rejects a short secret without echoing it', () => {
      const short = 'short-secret-value';
      const problems = problemsOf(env({ TORQUE_SECRET: short }));

      expect(problems.join('\n')).toMatch(/TORQUE_SECRET must be at least 32/);
      expect(problems.join('\n')).not.toContain(short);
    });
  });

  describe('ADMIN_EMAIL and ADMIN_PASSWORD', () => {
    it('rejects an email without @', () => {
      const problems = problemsOf(env({ ADMIN_EMAIL: 'admin.example.com' }));

      expect(problems.join('\n')).toMatch(
        /ADMIN_EMAIL must look like an email/
      );
    });

    it('keeps the password exactly (no trim) and never puts it in an error', () => {
      const config = loadConfig(
        env({
          ADMIN_EMAIL: 'admin@example.com',
          ADMIN_PASSWORD: ' correct horse 7 '
        })
      );

      expect(config.adminEmail).toBe('admin@example.com');
      expect(config.adminPassword).toBe(' correct horse 7 ');
    });

    it('rejects a weak ADMIN_PASSWORD and does not print it', () => {
      const weak = 'pw-1';
      const problems = problemsOf(env({ ADMIN_PASSWORD: weak }));

      expect(problems.join('\n')).toMatch(
        /ADMIN_PASSWORD is too weak: Password must be at least 10 characters/
      );
      expect(problems.join('\n')).not.toContain(weak);
    });

    it('checks ADMIN_PASSWORD against the email and the configured minimum', () => {
      const problems = problemsOf(
        env({
          ADMIN_EMAIL: 'boss@example.com',
          ADMIN_PASSWORD: 'boss@example.com'
        })
      );

      expect(problems.join('\n')).toMatch(/ADMIN_PASSWORD is too weak/);
      expect(loadConfig(env({ ADMIN_PASSWORD: 'k7-mx-pq2', TORQUE_MIN_PASSWORD_LENGTH: '8' })).adminPassword).toBe('k7-mx-pq2');
    });

    it('treats an empty ADMIN_PASSWORD as unset', () => {
      expect(loadConfig(env({ ADMIN_PASSWORD: '' })).adminPassword).toBeUndefined();
    });
  });

  describe('TORQUE_MIN_PASSWORD_LENGTH', () => {
    it('defaults to 10', () => {
      expect(loadConfig(env()).minPasswordLength).toBe(10);
    });

    it('accepts 8 and 128, the limits', () => {
      expect(loadConfig(env({ TORQUE_MIN_PASSWORD_LENGTH: '8' })).minPasswordLength).toBe(8);
      expect(loadConfig(env({ TORQUE_MIN_PASSWORD_LENGTH: '128' })).minPasswordLength).toBe(128);
    });

    it('rejects 7, 129, a decimal and text', () => {
      for (const raw of ['7', '129', '12.5', 'ten']) {
        const problems = problemsOf(env({ TORQUE_MIN_PASSWORD_LENGTH: raw }));

        expect(problems.join('\n')).toMatch(
          /TORQUE_MIN_PASSWORD_LENGTH must be an integer from 8 to 128/
        );
      }
    });
  });

  describe('paths', () => {
    it('rejects a DB_PATH whose folder does not exist', () => {
      const problems = problemsOf(
        env({ DB_PATH: path.join(tmpRoot, 'missing', 'x.db') })
      );

      expect(problems.join('\n')).toMatch(/DB_PATH directory does not exist/);
    });

    it('rejects a DB_PATH that is a directory', () => {
      fs.mkdirSync(dataDir, { recursive: true });

      const problems = problemsOf(env({ DB_PATH: dataDir }));

      expect(problems.join('\n')).toMatch(/DB_PATH is a directory/);
    });

    it('rejects a TORQUE_DATA_DIR that is a file', () => {
      fs.writeFileSync(dataDir, 'not a folder');

      const problems = problemsOf(env());

      expect(problems.join('\n')).toMatch(/TORQUE_DATA_DIR is not a directory/);
    });

    it('resolves TORQUE_UPLOADS_DIR to an absolute path', () => {
      const config = loadConfig(env({ TORQUE_UPLOADS_DIR: 'my-uploads' }));

      expect(path.isAbsolute(config.uploadsDir)).toBe(true);
      expect(config.uploadsDir).toBe(path.resolve('my-uploads'));
    });
  });

  it('reports all problems in one error', () => {
    const problems = problemsOf(
      env({
        PORT: 'abc',
        NODE_ENV: 'staging',
        HOST: 'a b',
        TORQUE_TRUST_PROXY: 'yes'
      })
    );

    expect(problems).toHaveLength(4);
  });

  it('builds one readable message with a line per problem', () => {
    try {
      loadConfig(env({ PORT: 'abc', HOST: 'a b' }));
      throw new Error('expected ConfigError');
    } catch (err) {
      expect(err.name).toBe('ConfigError');
      expect(err.message.split('\n')[0]).toBe('Invalid configuration:');
      expect(err.message).toMatch(/\n {2}- PORT must be/);
      expect(err.message).toMatch(/\n {2}- HOST must be/);
    }
  });
});
