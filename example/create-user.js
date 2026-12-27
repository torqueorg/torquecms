import path from 'node:path';
import { v7 as uuid } from 'uuid';
import crud from '../src/libs/crud/index.js';
import dbs from '../src/libs/db/index.js';
import auth from '../src/libs/auth/index.js';
import { normalizeEmail } from '../src/libs/auth/bootstrap.js';
import theme from './theme/index.js';

const [rawEmail, password] = process.argv.slice(2);

if (!rawEmail || !password) {
  console.error('Usage: node example/create-user.js <email> <password>');
  process.exit(1);
}

const email = normalizeEmail(rawEmail);
const dbPath =
  process.env.DB_PATH || path.join(import.meta.dirname, 'example.db');

const dbSchemas = theme.dbTables.map(dbTable => ({
  name: dbTable.name,
  fields: [...crud.fields, ...dbTable.fields]
}));
const db = new dbs.sqlite(dbPath, dbSchemas);

try {
  await db.ready;

  const hash = await auth.hashPassword(password);
  const stamp = new Date().toISOString();
  const existing = await db.getOneBy('user', 'email', email);

  if (existing) {
    await db.updateOne('user', existing.id, {
      password: hash,
      modified: stamp
    });
    console.log(`Password updated for ${email}`);
  } else {
    await db.addOne('user', {
      id: uuid(),
      firstName: 'Admin',
      lastName: '',
      email,
      password: hash,
      recoveryToken: '',
      created: stamp,
      modified: stamp
    });
    console.log(`User created: ${email}`);
  }
} catch (err) {
  console.error('create-user failed:', err.message);
  process.exitCode = 1;
} finally {
  await db.close();
}
