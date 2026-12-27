import {
  validatePassword,
  assertPassword,
  assertMinLength,
  isTooLong,
  weakPasswordError,
  WEAK_PASSWORD
} from './passwordPolicy.js';

const GOOD = 'correct horse 7 staple';

describe('validatePassword', () => {
  it('accepts a long password with no composition rules', () => {
    expect(validatePassword(GOOD)).toEqual({ ok: true, errors: [] });
    expect(validatePassword('lowercaseonlyletters')).toEqual({
      ok: true,
      errors: []
    });
  });

  it('rejects anything that is not a string', () => {
    for (const value of [undefined, null, 12345678901, {}, ['abcdefghijk']]) {
      const result = validatePassword(value);

      expect(result.ok).toBe(false);
      expect(result.errors).toEqual(['Password must be a string']);
    }
  });

  describe('length (characters, default min 10, max 256)', () => {
    it('min-1 fails and min passes', () => {
      expect(validatePassword('a1b2c3d4e').ok).toBe(false);
      expect(validatePassword('a1b2c3d4eF').ok).toBe(true);
    });

    it('max passes and max+1 fails', () => {
      expect(validatePassword('x1'.repeat(128)).ok).toBe(true);
      const tooLong = validatePassword('x1'.repeat(128) + 'y');

      expect(tooLong.ok).toBe(false);
      expect(tooLong.errors).toEqual(['Password must be at most 256 characters']);
    });

    it('honours custom minLength and maxLength', () => {
      expect(validatePassword('k7-mx-p', { minLength: 8 }).ok).toBe(false);
      expect(validatePassword('k7-mx-pq', { minLength: 8 }).ok).toBe(true);
      expect(validatePassword('k7-mx-pq2', { minLength: 8, maxLength: 8 }).ok).toBe(false);
      expect(validatePassword('k7-mx-pq', { minLength: 8, maxLength: 8 }).ok).toBe(true);
    });

    it('reports the min message for minLength 12', () => {
      expect(validatePassword('k7-mx-pq2', { minLength: 12 }).errors).toEqual([
        'Password must be at least 12 characters'
      ]);
    });
  });

  describe('unicode', () => {
    it('counts characters, not UTF-16 units', () => {
      // 10 Cyrillic letters: 10 characters, 10 UTF-16 units.
      expect(validatePassword('пароль-абв').ok).toBe(true);
      // 10 emoji (two kinds, so not one character repeated): 20 UTF-16 units.
      expect(validatePassword('😀😃'.repeat(5)).ok).toBe(true);
      expect(validatePassword('😀😃'.repeat(4) + '😀').ok).toBe(false);
    });

    it('emoji at the max boundary: 256 passes, 257 fails', () => {
      expect(validatePassword('😀😃'.repeat(128)).ok).toBe(true);
      expect(validatePassword('😀😃'.repeat(128) + '😀').ok).toBe(false);
    });

    it('a two-letter pattern is not one character repeated', () => {
      expect(validatePassword('ёжёжёжёжёж').ok).toBe(true);
    });
  });

  it('rejects a password that is only whitespace, and keeps spaces inside', () => {
    expect(validatePassword(' '.repeat(12)).errors).toContain(
      'Password must not be only whitespace'
    );
    expect(validatePassword('\t\n    \t\t\t').ok).toBe(false);
    expect(validatePassword(' correct horse ').ok).toBe(true);
  });

  describe('email rule (case-insensitive)', () => {
    const email = 'Boss@Example.com';

    it('rejects the whole email as the password', () => {
      expect(validatePassword('boss@example.com', { email }).ok).toBe(false);
      expect(validatePassword('BOSS@EXAMPLE.COM', { email }).ok).toBe(false);
    });

    it('rejects the local part of the email', () => {
      const result = validatePassword('BOSS', { email, minLength: 4 });

      expect(result.ok).toBe(false);
      expect(result.errors).toEqual([
        'Password must not be the email address or its user name'
      ]);
    });

    it('allows a password that only contains the email', () => {
      expect(validatePassword('boss@example.com-2026', { email }).ok).toBe(true);
    });

    it('is skipped when no email is given', () => {
      expect(validatePassword('boss@example.com').ok).toBe(true);
    });
  });

  describe('common passwords (case-insensitive)', () => {
    it('rejects entries from the built-in list in any case', () => {
      for (const entry of ['password123', 'PASSWORD123', 'Qwerty123', 'iLoveYou']) {
        const result = validatePassword(entry, { minLength: 8 });

        expect(result.ok).toBe(false);
        expect(result.errors).toContain('Password is too common');
      }
    });

    it('accepts a near miss that is not in the list', () => {
      expect(validatePassword('password123x').ok).toBe(true);
    });
  });

  describe('repeated character', () => {
    it('rejects one character repeated', () => {
      expect(validatePassword('aaaaaaaaaa').errors).toEqual([
        'Password must not be one character repeated'
      ]);
      expect(validatePassword('----------').ok).toBe(false);
    });

    it('accepts two different characters', () => {
      expect(validatePassword('aaaaaaaaab').ok).toBe(true);
    });
  });

  describe('simple sequences', () => {
    it('rejects 1234567890, abcdefghij and reverse runs', () => {
      for (const value of ['1234567890', 'abcdefghij', 'zyxwvutsrq', '0987654321']) {
        const result = validatePassword(value);

        expect(result.ok).toBe(false);
        expect(result.errors.join(' ')).toMatch(/simple sequence/);
      }
    });

    it('accepts a run that is broken', () => {
      expect(validatePassword('ab12cd34ef').ok).toBe(true);
      expect(validatePassword('1234567891').ok).toBe(true);
    });
  });

  it('collects every problem at once', () => {
    const result = validatePassword(' \t \t \t ', { minLength: 10 });

    expect(result.ok).toBe(false);
    expect(result.errors).toEqual([
      'Password must be at least 10 characters',
      'Password must not be only whitespace'
    ]);
  });

  it('never throws, and fails closed on bad options', () => {
    expect(() => validatePassword('x', null)).not.toThrow();
    expect(validatePassword(GOOD, { minLength: 'ten' }).ok).toBe(false);
    expect(validatePassword(GOOD, { minLength: 0 }).ok).toBe(false);
    expect(validatePassword(GOOD, { maxLength: 5000 }).ok).toBe(false);
    expect(validatePassword(GOOD, { minLength: 20, maxLength: 10 }).ok).toBe(false);
  });

  it('does not trim or change the password', () => {
    const value = '  correct horse 7 staple  ';

    expect(assertPassword(value)).toBe(value);
    expect(validatePassword(value).ok).toBe(true);
  });
});

describe('assertPassword', () => {
  it('returns the password when it passes', () => {
    expect(assertPassword(GOOD)).toBe(GOOD);
  });

  it('throws an Error with code WEAK_PASSWORD and lists the problems', () => {
    let caught;

    try {
      assertPassword('short', { minLength: 10 });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(Error);
    expect(caught.code).toBe(WEAK_PASSWORD);
    expect(caught.message).toContain('Password must be at least 10 characters');
    expect(caught.message).not.toContain('short');
  });
});

describe('weakPasswordError', () => {
  it('builds the error with a prefix and the list of problems', () => {
    const err = weakPasswordError('ADMIN_PASSWORD is too weak', ['one', 'two']);

    expect(err.message).toBe('ADMIN_PASSWORD is too weak: one; two');
    expect(err.code).toBe('WEAK_PASSWORD');
    expect(err.errors).toEqual(['one', 'two']);
  });
});

describe('isTooLong', () => {
  it('uses the character count, with a cheap pre-check', () => {
    expect(isTooLong('x'.repeat(256), 256)).toBe(false);
    expect(isTooLong('x'.repeat(257), 256)).toBe(true);
    expect(isTooLong('😀'.repeat(256), 256)).toBe(false);
    expect(isTooLong('😀'.repeat(257), 256)).toBe(true);
    expect(isTooLong('x'.repeat(10 * 1024 * 1024), 256)).toBe(true);
  });

  it('returns false for non-strings (callers handle types)', () => {
    expect(isTooLong(undefined, 256)).toBe(false);
  });
});

describe('assertMinLength', () => {
  it('accepts 8 to 128 and rejects values outside that range', () => {
    expect(assertMinLength(8)).toBe(8);
    expect(assertMinLength(128)).toBe(128);
    expect(() => assertMinLength(7)).toThrow(RangeError);
    expect(() => assertMinLength(129)).toThrow(RangeError);
    expect(() => assertMinLength(10.5)).toThrow(RangeError);
    expect(() => assertMinLength('10')).toThrow(RangeError);
  });
});
