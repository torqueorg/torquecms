import createAuth from './createAuth.js';
import destroyAuth from './destroyAuth.js';
import verifyAuth from './verifyAuth.js';
import optionalAuth from './optionalAuth.js';
import {
  hashPassword,
  verifyPassword,
  verifyDummyPassword
} from './password.js';
import { loadSecret } from './secret.js';
import { createRateLimiter } from './rateLimit.js';
import { ensureAdmin } from './bootstrap.js';
import {
  validatePassword,
  assertPassword,
  WEAK_PASSWORD,
  DEFAULT_MIN_LENGTH,
  DEFAULT_MAX_LENGTH,
  MIN_LENGTH_RANGE
} from './passwordPolicy.js';

export default {
  createAuth,
  destroyAuth,
  verifyAuth,
  optionalAuth,
  hashPassword,
  verifyPassword,
  verifyDummyPassword,
  loadSecret,
  createRateLimiter,
  ensureAdmin,
  validatePassword,
  assertPassword,
  WEAK_PASSWORD,
  DEFAULT_MIN_LENGTH,
  DEFAULT_MAX_LENGTH,
  MIN_LENGTH_RANGE
};
