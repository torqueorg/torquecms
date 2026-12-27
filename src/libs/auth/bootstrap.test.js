import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crud from '../crud/index.js';
import Sqlite from '../db/sqlite.js';
import { verifyPassword } from './password.js';
import { ensureAdmin } from './bootstrap.js';
import { validatePassword } from './passwordPolicy.js';

const userTable = {
  name: 'user',
  fields: [
    ...crud.fields,
    { name: 'firstName', type: 'TEXT', params: ['NOT', 'NULL'] },
    { name: 'lastName', type: 'TEXT', params: ['NOT', 'NULL'] },
    { name: 'email', type: 'TEXT', params: ['NOT', 'NULL'] },
    { name: 'password', type: 'TEXT', params: ['NOT', 'NULL'] },
    { name: 'recoveryToken', type: 'TEXT', params: ['NOT', 'NULL'] }
  ]
};

describe('ensureAdmin', () => {
  let tmpRoot;
  let db;

  beforeEach(async () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'torque-bootstrap-'));
    db = new Sqlite(path.join(tmpRoot, 'boot.db'), [userTable]);
    await db.ready;
  });

  afterEach(async () => {
    await db.close();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('creates exactly one admin with ADMIN_EMAIL and ADMIN_PASSWORD', async () => {
    const lines = [];
    const log = (...args) => lines.push(args.join(' '));

    await expect(
      ensureAdmin(db, {
        email: '  Boss@Example.COM ',
        password: 'correct-horse',
        log
      })
    ).resolves.toBe(true);

    await ensureAdmin(db, {
      email: 'other@example.com',
      password: 'other-pass',
      log
    });

    const users = await db.get('user');

    expect(users).toHaveLength(1);
    expect(users[0].email).toBe('boss@example.com');
    expect(users[0].firstName).toBe('Admin');
    expect(users[0].lastName).toBe('');
    expect(users[0].recoveryToken).toBe('');
    expect(await verifyPassword('correct-horse', users[0].password)).toBe(true);
    expect(users[0].password).not.toContain('correct-horse');
  });

  it('does nothing when a user already exists', async () => {
    await db.addOne('user', {
      id: 'existing',
      firstName: 'Ann',
      lastName: 'Lee',
      email: 'ann@example.com',
      password: 'x',
      recoveryToken: '',
      created: 'c',
      modified: 'm'
    });

    await expect(
      ensureAdmin(db, { email: 'admin@example.com', password: 'correct-horse' })
    ).resolves.toBe(false);

    const users = await db.get('user');

    expect(users).toHaveLength(1);
    expect(users[0].email).toBe('ann@example.com');
  });

  it('generates admin@localhost with a 16-char password and prints it once', async () => {
    const lines = [];
    const log = (...args) => lines.push(args.join(' '));

    await ensureAdmin(db, { log });
    await ensureAdmin(db, { log });

    const users = await db.get('user');
    expect(users).toHaveLength(1);
    expect(users[0].email).toBe('admin@localhost');

    const printed = lines.join('\n');
    const match = printed.match(/password: (\S+)/);

    expect(match).not.toBeNull();
    expect(match[1]).toHaveLength(16);
    expect(await verifyPassword(match[1], users[0].password)).toBe(true);
    expect(printed.match(/password: /g)).toHaveLength(1);
  });

  it('rejects a weak ADMIN_PASSWORD with WEAK_PASSWORD and creates no user', async () => {
    const lines = [];
    const log = (...args) => lines.push(args.join(' '));

    let caught;

    try {
      await ensureAdmin(db, { email: 'boss@example.com', password: 'short', log });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(Error);
    expect(caught.code).toBe('WEAK_PASSWORD');
    expect(caught.message).toMatch(/^ADMIN_PASSWORD is too weak: /);
    expect(caught.message).toMatch(/at least 10 characters/);
    expect(caught.message).not.toContain('short');
    expect(lines).toEqual([]);
    expect(await db.get('user')).toHaveLength(0);
  });

  it('rejects a weak ADMIN_PASSWORD even when a user already exists', async () => {
    await db.addOne('user', {
      id: 'existing',
      firstName: 'Ann',
      lastName: 'Lee',
      email: 'ann@example.com',
      password: 'x',
      recoveryToken: '',
      created: 'c',
      modified: 'm'
    });

    await expect(
      ensureAdmin(db, { email: 'ann@example.com', password: 'password123' })
    ).rejects.toMatchObject({ code: 'WEAK_PASSWORD' });
  });

  it('rejects an ADMIN_PASSWORD equal to the admin email', async () => {
    await expect(
      ensureAdmin(db, { email: 'boss@example.com', password: 'Boss@Example.com' })
    ).rejects.toMatchObject({ code: 'WEAK_PASSWORD' });
    expect(await db.get('user')).toHaveLength(0);
  });

  it('uses minLength for ADMIN_PASSWORD: 9 characters fail by default, pass with minLength 8', async () => {
    await expect(
      ensureAdmin(db, { email: 'boss@example.com', password: 'k7-mx-pq2' })
    ).rejects.toMatchObject({ code: 'WEAK_PASSWORD' });

    await expect(
      ensureAdmin(db, {
        email: 'boss@example.com',
        password: 'k7-mx-pq2',
        minLength: 8,
        log: () => {}
      })
    ).resolves.toBe(true);
  });

  it('a generated password passes the policy (default and large minLength)', async () => {
    const lines = [];
    const log = (...args) => lines.push(args.join(' '));

    await ensureAdmin(db, { email: 'gen@example.com', minLength: 128, log });

    const printed = lines.join('\n').match(/password: (\S+)/)[1];
    const users = await db.get('user');

    expect(printed).toHaveLength(128);
    expect(validatePassword(printed, { email: 'gen@example.com', minLength: 128 }).ok).toBe(true);
    expect(await verifyPassword(printed, users[0].password)).toBe(true);
  });

  it('never falls back to a random password when ADMIN_PASSWORD is weak', async () => {
    const lines = [];
    const log = (...args) => lines.push(args.join(' '));

    await expect(
      ensureAdmin(db, { password: 'aaaaaaaaaaaaaaaa', log })
    ).rejects.toMatchObject({ code: 'WEAK_PASSWORD' });
    expect(lines).toEqual([]);
  });
});
