import { randomBytes, scryptSync } from 'node:crypto';
import {
  hashPassword,
  verifyPassword,
  verifyDummyPassword
} from './password.js';

const FORMAT = /^scrypt\$16384\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{128}$/;

// Builds a stored hash the way older versions did, with no policy check.
function legacyHash(plain) {
  const salt = randomBytes(16);
  const key = scryptSync(plain, salt, 64, { N: 16384, r: 8, p: 1 });

  return ['scrypt', 16384, 8, 1, salt.toString('hex'), key.toString('hex')].join(
    '$'
  );
}

describe('password hashing', () => {
  it('hashPassword returns the scrypt format with N=16384, r=8, p=1', async () => {
    const hash = await hashPassword('correct-horse');

    expect(hash).toMatch(FORMAT);
  });

  it('verifyPassword accepts the right password', async () => {
    const hash = await hashPassword('correct-horse');

    expect(await verifyPassword('correct-horse', hash)).toBe(true);
  });

  it('verifyPassword rejects a wrong password', async () => {
    const hash = await hashPassword('correct-horse');

    expect(await verifyPassword('wrong-horse', hash)).toBe(false);
  });

  it('uses a new salt for each hash of the same password', async () => {
    const a = await hashPassword('correct-horse');
    const b = await hashPassword('correct-horse');

    expect(a).not.toBe(b);
  });

  it('verifyPassword returns false for malformed stored values and never throws', async () => {
    const malformed = [
      '',
      'plaintext',
      'scrypt$16384$8$1$zz$zz',
      'scrypt$16384$8$1$' + 'a'.repeat(32) + '$' + 'b'.repeat(10),
      'bcrypt$10$xxxx',
      undefined,
      null,
      42
    ];

    for (const stored of malformed) {
      await expect(verifyPassword('anything', stored)).resolves.toBe(false);
    }
  });

  it('verifyPassword returns false for a non-string or empty password', async () => {
    const hash = await hashPassword('correct-horse');

    await expect(verifyPassword('', hash)).resolves.toBe(false);
    await expect(verifyPassword(undefined, hash)).resolves.toBe(false);
    await expect(verifyPassword(12345, hash)).resolves.toBe(false);
  });

  it('hashPassword rejects an empty password with code WEAK_PASSWORD', async () => {
    const err = await hashPassword('').catch(e => e);

    expect(err).toBeInstanceOf(Error);
    expect(err.code).toBe('WEAK_PASSWORD');
  });

  it('hashPassword enforces the policy: too short, common and repeated are rejected', async () => {
    await expect(hashPassword('short')).rejects.toMatchObject({
      code: 'WEAK_PASSWORD'
    });
    await expect(hashPassword('password123')).rejects.toMatchObject({
      code: 'WEAK_PASSWORD'
    });
    await expect(hashPassword('aaaaaaaaaaaa')).rejects.toMatchObject({
      code: 'WEAK_PASSWORD'
    });
  });

  it('hashPassword accepts minLength and email options', async () => {
    await expect(
      hashPassword('k7-mx-pq2', { minLength: 8 })
    ).resolves.toMatch(FORMAT);
    await expect(
      hashPassword('boss@example.com', { email: 'boss@example.com' })
    ).rejects.toMatchObject({ code: 'WEAK_PASSWORD' });
  });

  it('hashPassword accepts a 256 character password and rejects 257', async () => {
    await expect(hashPassword('x1'.repeat(128))).resolves.toMatch(FORMAT);
    await expect(hashPassword('x1'.repeat(128) + 'y')).rejects.toMatchObject({
      code: 'WEAK_PASSWORD'
    });
  });

  it('verifyPassword accepts a legacy short password (login is not policy-checked)', async () => {
    const stored = legacyHash('abc');

    await expect(verifyPassword('abc', stored)).resolves.toBe(true);
    await expect(verifyPassword('abd', stored)).resolves.toBe(false);
  });

  it('verifyPassword returns false for input over 256 characters without hashing', async () => {
    const stored = await hashPassword('correct-horse');

    await expect(verifyPassword('x1'.repeat(128) + 'y', stored)).resolves.toBe(false);
    await expect(verifyPassword('ab'.repeat(500000), stored)).resolves.toBe(false);
    await expect(verifyPassword('😀'.repeat(257), stored)).resolves.toBe(false);
  });

  it('verifyDummyPassword always returns false', async () => {
    await expect(verifyDummyPassword('anything')).resolves.toBe(false);
  });
});
