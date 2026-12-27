import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const SECRET_FILE = '.torque-secret';
const SECRET_PATTERN = /^[0-9a-f]{64}$/;

// Cookie signing secret. Order: options.secret, then TORQUE_SECRET, then a
// file that is created once and reused on restart. The file is secretFile when
// given, otherwise it sits next to the database.
function loadSecret({ secret, dbPath, secretFile } = {}) {
  if (secret) {
    return String(secret);
  }

  if (process.env.TORQUE_SECRET) {
    return process.env.TORQUE_SECRET;
  }

  if (!dbPath && !secretFile) {
    throw new Error(
      'Cookie secret needs options.secret, TORQUE_SECRET, dbPath or secretFile'
    );
  }

  const file = secretFile
    ? path.resolve(secretFile)
    : path.join(path.dirname(path.resolve(dbPath)), SECRET_FILE);

  if (fs.existsSync(file)) {
    const existing = fs.readFileSync(file, 'utf8').trim();

    if (!SECRET_PATTERN.test(existing)) {
      throw new Error(`Invalid cookie secret file: ${file}`);
    }

    return existing;
  }

  const value = randomBytes(32).toString('hex');

  try {
    fs.writeFileSync(file, `${value}\n`, { mode: 0o600, flag: 'wx' });
  } catch (err) {
    if (err.code !== 'EEXIST') {
      throw err;
    }

    return loadSecret({ dbPath, secretFile });
  }

  return value;
}

export { loadSecret, SECRET_FILE };

export default loadSecret;
