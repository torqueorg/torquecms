// Password rules for the auth library. The rules check the password only.
// There are no composition rules (no "must contain a symbol"). The password
// is never trimmed or changed. Unicode is allowed.
//
// Policy checks never throw. assertPassword() throws an Error with
// code === 'WEAK_PASSWORD' when a password is rejected.

export const WEAK_PASSWORD = 'WEAK_PASSWORD';

export const DEFAULT_MIN_LENGTH = 10;
export const DEFAULT_MAX_LENGTH = 256;

// Limits for the minLength setting (also used by TORQUE_MIN_PASSWORD_LENGTH).
export const MIN_LENGTH_RANGE = Object.freeze({ min: 8, max: 128 });

// Hard ceiling for maxLength. It keeps scrypt input bounded.
const MAX_LENGTH_CEILING = 1024;

// Small list of the most common passwords. Compared in lower case.
const COMMON_PASSWORDS = new Set(
  [
    'password', 'password1', 'password12', 'password123', 'password1234',
    'passw0rd', 'p@ssw0rd', 'p@ssword', 'pa55word', 'passwd', 'pass', 'password!',
    'password1!', 'letmein', 'letmein1', 'welcome', 'welcome1', 'welcome123',
    'welcome!', 'qwerty', 'qwerty123', 'qwerty1234', 'qwertyui', 'qwertyuiop',
    'qazwsx', 'qazwsxedc', '1qaz2wsx', '1q2w3e4r', '1q2w3e4r5t', 'asdfgh',
    'asdfghj', 'asdfghjk', 'asdfghjkl', 'zxcvbn', 'zxcvbnm', 'azerty',
    '123456', '1234567', '12345678', '123456789', '1234567890', '12345',
    '1234', '123123', '111111', '000000', '11111111', '00000000', '654321',
    '987654321', '121212', '999999', '555555', '666666', '7777777',
    '1111111111', 'abc123', 'abcd1234', 'abcdef', 'abcdefg', 'abcdefgh',
    'abcdefghij', 'abc12345', 'iloveyou', 'iloveu', 'monkey', 'dragon',
    'shadow', 'sunshine', 'princess', 'football', 'baseball', 'soccer',
    'superman', 'batman', 'trustno1', 'starwars', 'master', 'hello',
    'hello123', 'freedom', 'whatever', 'computer', 'internet', 'changeme',
    'changeme1', 'secret', 'secret123', 'default', 'default1', 'temp1234',
    'admin', 'admin123', 'administrator', 'root', 'toor', 'login', 'guest',
    'test', 'test123'
  ].map(entry => entry.toLowerCase())
);

const DIGITS = /^[0-9]$/;

function isDigit(char) {
  return DIGITS.test(char);
}

// Returns +1 or -1 when b follows a in a simple run, otherwise 0. Digits wrap
// from 9 to 0, so "1234567890" counts as a run.
function stepOf(a, b) {
  const x = a.codePointAt(0);
  const y = b.codePointAt(0);

  if (isDigit(a) && isDigit(b)) {
    const delta = (y - x + 10) % 10;

    return delta === 1 ? 1 : delta === 9 ? -1 : 0;
  }

  const delta = y - x;

  return delta === 1 || delta === -1 ? delta : 0;
}

// True for runs such as "abcdefghij", "zyxwvu" or "1234567890".
function isSimpleSequence(chars) {
  if (chars.length < 3) {
    return false;
  }

  const step = stepOf(chars[0], chars[1]);

  if (step === 0) {
    return false;
  }

  for (let i = 2; i < chars.length; i++) {
    if (stepOf(chars[i - 1], chars[i]) !== step) {
      return false;
    }
  }

  return true;
}

// Counts characters (code points). Stops once the count is above `limit`, so
// a huge input costs little.
function countCharacters(text, limit) {
  let count = 0;

  for (const char of text) {
    count += 1;

    if (count > limit) {
      return count;
    }
  }

  return count;
}

// True when the password has more than `limit` characters. The UTF-16 length
// is a cheap first check: a string with 2 x limit code units or fewer is
// counted exactly. Any longer string has more than `limit` characters.
export function isTooLong(password, limit) {
  if (typeof password !== 'string') {
    return false;
  }

  if (password.length > limit * 2) {
    return true;
  }

  return countCharacters(password, limit) > limit;
}

function isValidOptions(minLength, maxLength) {
  return (
    Number.isInteger(minLength) &&
    Number.isInteger(maxLength) &&
    minLength >= 1 &&
    maxLength <= MAX_LENGTH_CEILING &&
    minLength <= maxLength
  );
}

function isRepeatedCharacter(chars) {
  return chars.length > 0 && chars.every(char => char === chars[0]);
}

// options: { email, minLength = 10, maxLength = 256 }.
// Returns { ok, errors }. Bad option values fail closed (ok: false).
export function validatePassword(password, options) {
  try {
    const { email, minLength = DEFAULT_MIN_LENGTH, maxLength = DEFAULT_MAX_LENGTH } =
      options || {};

    if (!isValidOptions(minLength, maxLength)) {
      return {
        ok: false,
        errors: ['Password policy settings are invalid']
      };
    }

    if (typeof password !== 'string') {
      return { ok: false, errors: ['Password must be a string'] };
    }

    const errors = [];
    const length = countCharacters(password, maxLength);

    if (length < minLength) {
      errors.push(`Password must be at least ${minLength} characters`);
    } else if (length > maxLength) {
      errors.push(`Password must be at most ${maxLength} characters`);
    }

    if (password.length > 0 && password.trim() === '') {
      errors.push('Password must not be only whitespace');
    }

    const lower = password.toLowerCase();

    if (typeof email === 'string' && email.trim() !== '') {
      const normalized = email.trim().toLowerCase();
      const localPart = normalized.split('@')[0];

      if (lower === normalized || (localPart && lower === localPart)) {
        errors.push('Password must not be the email address or its user name');
      }
    }

    if (COMMON_PASSWORDS.has(lower)) {
      errors.push('Password is too common');
    }

    const chars = Array.from(password);

    if (isRepeatedCharacter(chars)) {
      errors.push('Password must not be one character repeated');
    } else if (isSimpleSequence(chars)) {
      errors.push('Password must not be a simple sequence like 1234567890');
    }

    return { ok: errors.length === 0, errors };
  } catch {
    return { ok: false, errors: ['Password could not be checked'] };
  }
}

// Builds the WEAK_PASSWORD error. `prefix` names the source, for example
// "ADMIN_PASSWORD is too weak".
export function weakPasswordError(prefix, errors) {
  const err = new Error(`${prefix}: ${errors.join('; ')}`);

  err.code = WEAK_PASSWORD;
  err.errors = Object.freeze([...errors]);

  return err;
}

// Throws WEAK_PASSWORD when the password does not pass the policy.
export function assertPassword(password, options) {
  const result = validatePassword(password, options);

  if (!result.ok) {
    throw weakPasswordError('Password rejected', result.errors);
  }

  return password;
}

// Checks a minLength setting from an app or the environment. Throws a
// RangeError when it is outside MIN_LENGTH_RANGE.
export function assertMinLength(value) {
  const { min, max } = MIN_LENGTH_RANGE;

  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(
      `minLength must be an integer from ${min} to ${max} (got ${value})`
    );
  }

  return value;
}

export default { validatePassword, assertPassword };
