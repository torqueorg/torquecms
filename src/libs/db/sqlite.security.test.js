import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crud from '../crud/index.js';
import Sqlite from './sqlite.js';

const userTable = {
  name: 'user',
  fields: [
    ...crud.fields,
    { name: 'email', type: 'TEXT', params: ['NOT', 'NULL'] },
    { name: 'password', type: 'TEXT', params: ['NOT', 'NULL'] }
  ]
};

describe('Sqlite identifiers and getOneBy', () => {
  let tmpRoot;
  let db;

  beforeAll(async () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'torque-sqlite-'));
    db = new Sqlite(path.join(tmpRoot, 'ids.db'), [userTable]);
    await db.ready;
    await db.addOne('user', {
      id: 'u1',
      email: 'one@example.com',
      password: 'p',
      created: 'c',
      modified: 'm'
    });
  });

  afterAll(async () => {
    await db.close();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('getOneBy finds a row by column and returns undefined when missing', async () => {
    const row = await db.getOneBy('user', 'email', 'one@example.com');

    expect(row.id).toBe('u1');
    expect(
      await db.getOneBy('user', 'email', 'none@example.com')
    ).toBeUndefined();
  });

  it('getOneBy treats the value as data, not SQL', async () => {
    const row = await db.getOneBy('user', 'email', "x' OR '1'='1");

    expect(row).toBeUndefined();
  });

  it('getOneBy rejects an invalid table or column name', async () => {
    await expect(
      db.getOneBy('user; DROP TABLE user', 'email', 'x')
    ).rejects.toThrow(/Invalid SQL identifier/);
    await expect(db.getOneBy('user', 'email = 1 --', 'x')).rejects.toThrow(
      /Invalid SQL identifier/
    );
  });

  it('getOne rejects an invalid table name', async () => {
    await expect(db.getOne('user; DROP TABLE user', 'u1')).rejects.toThrow(
      /Invalid SQL identifier/
    );
  });

  it('addOne and updateOne reject invalid column keys', async () => {
    await expect(
      db.addOne('user', { id: 'u2', 'email) VALUES (1); --': 'x' })
    ).rejects.toThrow(/Invalid SQL identifier/);

    await expect(
      db.updateOne('user', 'u1', { 'password = 1, email': 'x' })
    ).rejects.toThrow(/Invalid SQL identifier/);
  });

  it('removeOne rejects an invalid table name', async () => {
    await expect(db.removeOne('user; --', 'u1')).rejects.toThrow(
      /Invalid SQL identifier/
    );
  });
});
