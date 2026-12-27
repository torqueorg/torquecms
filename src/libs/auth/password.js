import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import {
  assertPassword,
  DEFAULT_MAX_LENGTH,
  isTooLong
} from './passwordPolicy.js';

const scryptAsync = promisify(scrypt);

const ALGORITHM = 'scrypt';
const N = 16384;
const R = 8;
const P = 1;
const SALT_BYTES = 16;
const KEY_BYTES = 64;

// Login rejects longer input before any hashing. Same limit as the policy.
const MAX_PASSWORD_LENGTH = DEFAULT_MAX_LENGTH;

const STORED_PATTERN =
  /^scrypt\$(\d+)\$(\d+)\$(\d+)\$([0-9a-f]{32})\$([0-9a-f]{128})$/;

// Hashes without the policy check. Used only for the dummy hash, which is a
// random value and never a user password.
async function hashRaw(plain) {
  const salt = randomBytes(SALT_BYTES);
  const key = await scryptAsync(plain, salt, KEY_BYTES, { N, r: R, p: P });

  return [ALGORITHM, N, R, P, salt.toString('hex'), key.toString('hex')].join(
    '$'
  );
}

// Checks the password policy first. Throws an Error with code WEAK_PASSWORD
// when the password is rejected. Options: { email, minLength }.
async function hashPassword(plain, { email, minLength } = {}) {
  assertPassword(plain, { email, minLength, maxLength: MAX_PASSWORD_LENGTH });

  return hashRaw(plain);
}

// Never throws. Malformed input, unknown formats and wrong passwords all
// return false.
async function verifyPassword(plain, stored) {
  try {
    if (typeof plain !== 'string' || plain.length === 0) {
      return false;
    }

    // Cheap check before scrypt. Same generic false as a wrong password.
    if (isTooLong(plain, MAX_PASSWORD_LENGTH)) {
      return false;
    }

    if (typeof stored !== 'string') {
      return false;
    }

    const match = STORED_PATTERN.exec(stored);

    if (!match) {
      return false;
    }

    const [, n, r, p, saltHex, hashHex] = match;
    const expected = Buffer.from(hashHex, 'hex');
    const actual = await scryptAsync(
      plain,
      Buffer.from(saltHex, 'hex'),
      expected.length,
      { N: Number(n), r: Number(r), p: Number(p) }
    );

    return (
      actual.length === expected.length && timingSafeEqual(actual, expected)
    );
  } catch {
    return false;
  }
}

let dummyHash;

// Used when no user matches the email, so a failed login costs the same time
// as a real check. The hash is created once, on first use.
function verifyDummyPassword(plain) {
  if (!dummyHash) {
    dummyHash = hashRaw(randomBytes(32).toString('hex'));
  }

  return dummyHash.then(hash => verifyPassword(plain, hash));
}

export {
  hashPassword,
  verifyPassword,
  verifyDummyPassword,
  MAX_PASSWORD_LENGTH
};

export default { hashPassword, verifyPassword, verifyDummyPassword };
