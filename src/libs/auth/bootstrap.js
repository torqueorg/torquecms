import { randomBytes } from 'node:crypto';
import { v7 as uuid } from 'uuid';
import { hashPassword } from './password.js';
import {
  DEFAULT_MIN_LENGTH,
  validatePassword,
  weakPasswordError
} from './passwordPolicy.js';

const DEFAULT_EMAIL = 'admin@localhost';
const GENERATED_MIN_CHARS = 16;

function normalizeEmail(email) {
  return String(email).trim().toLowerCase();
}

// Random password that passes the policy. base64url has no spaces, so only
// the length and the simple-sequence and repeat rules can fail. The loop
// retries in those rare cases.
function generatePassword(policy) {
  const length = Math.max(GENERATED_MIN_CHARS, policy.minLength || DEFAULT_MIN_LENGTH);
  const bytes = Math.ceil((length * 3) / 4);

  for (;;) {
    const candidate = randomBytes(bytes).toString('base64url').slice(0, length);

    if (validatePassword(candidate, policy).ok) {
      return candidate;
    }
  }
}

// Creates the first admin when the user table is empty. Returns true when an
// admin was created. Never overwrites an existing user.
// A password from ADMIN_PASSWORD is checked against the policy every time,
// even when the user table is not empty. A weak value throws WEAK_PASSWORD.
// It never falls back to a random password.
async function ensureAdmin(
  db,
  { email, password, minLength, log = console.log } = {}
) {
  const adminEmail = normalizeEmail(email || DEFAULT_EMAIL);
  const policy = { email: adminEmail, minLength };

  if (password) {
    const check = validatePassword(password, policy);

    if (!check.ok) {
      throw weakPasswordError('ADMIN_PASSWORD is too weak', check.errors);
    }
  }

  const users = await db.get('user');

  if (users.length) {
    return false;
  }

  let adminPassword = password;
  let generated = false;

  if (!adminPassword) {
    adminPassword = generatePassword(policy);
    generated = true;
  }

  const hash = await hashPassword(adminPassword, policy);
  const stamp = new Date().toISOString();

  await db.addOne('user', {
    id: uuid(),
    firstName: 'Admin',
    lastName: '',
    email: adminEmail,
    password: hash,
    recoveryToken: '',
    created: stamp,
    modified: stamp
  });

  if (generated) {
    log('');
    log('============================================================');
    log('  TORQUE: first admin account created. Shown ONCE.');
    log(`  email:    ${adminEmail}`);
    log(`  password: ${adminPassword}`);
    log('  Change it with: npm run create-user -- <email> <password>');
    log('============================================================');
    log('');
  } else {
    log(`TORQUE: first admin account created for ${adminEmail}`);
  }

  return true;
}

export { ensureAdmin, normalizeEmail };

export default ensureAdmin;
