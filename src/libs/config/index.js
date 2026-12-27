import fs from 'node:fs';
import path from 'node:path';
import { parseOrigin } from '../csrf/index.js';
import { SECRET_FILE } from '../auth/secret.js';
import {
  validatePassword,
  DEFAULT_MIN_LENGTH,
  MIN_LENGTH_RANGE
} from '../auth/passwordPolicy.js';

// Production configuration from environment variables. Every problem is
// collected and reported in one ConfigError. Secret values are never put in
// an error message or a log.

const NODE_ENVS = ['development', 'production', 'test'];
const DEFAULT_PORT = 3000;
const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_SITE_TITLE = 'TorqueCMS';
const SECRET_MIN_LENGTH = 32;
const HOST_PATTERN = /^[A-Za-z0-9.\-:[\]]+$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+$/;

export class ConfigError extends Error {
  constructor(problems) {
    super(
      ['Invalid configuration:', ...problems.map(p => `  - ${p}`)].join('\n')
    );
    this.name = 'ConfigError';
    this.problems = Object.freeze([...problems]);
  }
}

// Empty and whitespace-only values count as unset.
function read(source, key) {
  const value = source[key];

  if (value === undefined || value === null) {
    return undefined;
  }

  const trimmed = String(value).trim();

  return trimmed === '' ? undefined : trimmed;
}

function parseNodeEnv(raw, problems) {
  const value = raw || 'development';

  if (!NODE_ENVS.includes(value)) {
    problems.push(
      `NODE_ENV must be one of ${NODE_ENVS.join(', ')} (got "${value}")`
    );
  }

  return value;
}

function parsePort(raw, problems) {
  if (raw === undefined) {
    return DEFAULT_PORT;
  }

  const port = Number(raw);

  if (!/^\d+$/.test(raw) || port < 1 || port > 65535) {
    problems.push(`PORT must be an integer from 1 to 65535 (got "${raw}")`);

    return DEFAULT_PORT;
  }

  return port;
}

function parseHost(raw, problems) {
  if (raw === undefined) {
    return DEFAULT_HOST;
  }

  if (!HOST_PATTERN.test(raw)) {
    problems.push(`HOST must be an IP address or host name (got "${raw}")`);

    return DEFAULT_HOST;
  }

  return raw;
}

// Express `trust proxy` value. Unset or '0' is off (false). '1' or a larger
// number is the number of proxy hops.
function parseTrustProxy(raw, problems) {
  if (raw === undefined || raw === '0') {
    return false;
  }

  if (!/^\d+$/.test(raw)) {
    problems.push(
      `TORQUE_TRUST_PROXY must be 0 (off) or a whole number of hops (got "${raw}")`
    );

    return false;
  }

  return Number(raw);
}

function parseOrigins(raw, problems) {
  if (raw === undefined) {
    return [];
  }

  const origins = [];

  raw
    .split(',')
    .map(entry => entry.trim())
    .filter(Boolean)
    .forEach(entry => {
      const origin = parseOrigin(entry);

      if (origin) {
        origins.push(origin);
      } else {
        problems.push(
          `TORQUE_ALLOWED_ORIGINS has an invalid entry "${entry}" (use http:// or https:// and a host)`
        );
      }
    });

  return [...new Set(origins)];
}

// Minimum password length. Unset means the default (10).
function parseMinPasswordLength(raw, problems) {
  if (raw === undefined) {
    return DEFAULT_MIN_LENGTH;
  }

  const { min, max } = MIN_LENGTH_RANGE;
  const value = Number(raw);

  if (!/^\d+$/.test(raw) || value < min || value > max) {
    problems.push(
      `TORQUE_MIN_PASSWORD_LENGTH must be an integer from ${min} to ${max} (got "${raw}")`
    );

    return DEFAULT_MIN_LENGTH;
  }

  return value;
}

// Keeps the exact value. A password is never trimmed. Empty means unset.
function readExact(source, key) {
  const value = source[key];

  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  return String(value);
}

function parseEmail(raw, problems) {
  if (raw !== undefined && !EMAIL_PATTERN.test(raw)) {
    problems.push('ADMIN_EMAIL must look like an email address');
  }

  return raw;
}

function parseSecret(raw, problems) {
  if (raw === undefined) {
    return undefined;
  }

  if (raw.length < SECRET_MIN_LENGTH) {
    problems.push(
      `TORQUE_SECRET must be at least ${SECRET_MIN_LENGTH} characters`
    );
  }

  return raw;
}

// Resolves a path against the current directory. Uses the fallback when unset.
function resolvePath(raw, fallback) {
  return path.resolve(raw === undefined ? fallback : raw);
}

function checkDataDir(dataDir, problems) {
  if (!fs.existsSync(dataDir)) {
    return;
  }

  if (!fs.statSync(dataDir).isDirectory()) {
    problems.push(`TORQUE_DATA_DIR is not a directory (${dataDir})`);
  }
}

// The default DB path sits in the data dir, which is created after validation.
// Only an explicit DB_PATH needs its folder to exist already.
function checkDbPath(dbPath, explicit, problems) {
  if (fs.existsSync(dbPath) && fs.statSync(dbPath).isDirectory()) {
    problems.push(`DB_PATH is a directory, not a file (${dbPath})`);
  }

  if (explicit && !fs.existsSync(path.dirname(dbPath))) {
    problems.push(`DB_PATH directory does not exist (${path.dirname(dbPath)})`);
  }
}

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }

  return value;
}

// Reads the config from `env` (default: process.env). `overrides` has the same
// names as the environment variables and wins over `env`.
// Throws ConfigError when a value is bad. Creates the data dir (mode 700) when
// it is missing and the config is valid.
export function loadConfig(env = process.env, overrides = {}) {
  const source = { ...env, ...overrides };
  const problems = [];

  const nodeEnv = parseNodeEnv(read(source, 'NODE_ENV'), problems);
  const port = parsePort(read(source, 'PORT'), problems);
  const host = parseHost(read(source, 'HOST'), problems);
  const trustProxy = parseTrustProxy(
    read(source, 'TORQUE_TRUST_PROXY'),
    problems
  );
  const allowedOrigins = parseOrigins(
    read(source, 'TORQUE_ALLOWED_ORIGINS'),
    problems
  );
  const secret = parseSecret(read(source, 'TORQUE_SECRET'), problems);
  const adminEmail = parseEmail(read(source, 'ADMIN_EMAIL'), problems);
  const minPasswordLength = parseMinPasswordLength(
    read(source, 'TORQUE_MIN_PASSWORD_LENGTH'),
    problems
  );
  const adminPassword = readExact(source, 'ADMIN_PASSWORD');

  if (adminPassword !== undefined) {
    const check = validatePassword(adminPassword, {
      email: adminEmail,
      minLength: minPasswordLength
    });

    if (!check.ok) {
      problems.push(`ADMIN_PASSWORD is too weak: ${check.errors.join('; ')}`);
    }
  }

  const siteTitle = read(source, 'TORQUE_SITE_TITLE') || DEFAULT_SITE_TITLE;

  const dataDir = resolvePath(
    read(source, 'TORQUE_DATA_DIR'),
    path.join(process.cwd(), 'data')
  );
  const explicitDbPath = read(source, 'DB_PATH');
  const dbPath = resolvePath(explicitDbPath, path.join(dataDir, 'torque.db'));
  const uploadsDir = resolvePath(
    read(source, 'TORQUE_UPLOADS_DIR'),
    path.join(dataDir, 'uploads')
  );

  checkDataDir(dataDir, problems);
  checkDbPath(dbPath, explicitDbPath !== undefined, problems);

  if (problems.length) {
    throw new ConfigError(problems);
  }

  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    fs.chmodSync(dataDir, 0o700);
  }

  return deepFreeze({
    nodeEnv,
    isProduction: nodeEnv === 'production',
    port,
    host,
    trustProxy,
    dataDir,
    dbPath,
    uploadsDir,
    // Undefined when TORQUE_SECRET is unset. The secret file is then used.
    secret,
    secretFile: path.join(dataDir, SECRET_FILE),
    allowedOrigins,
    siteTitle,
    adminEmail,
    adminPassword,
    minPasswordLength
  });
}

export default loadConfig;
