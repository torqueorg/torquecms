import debugSetup from 'debug';
import auth from '../../../../../src/libs/auth/index.js';
import { normalizeEmail } from '../../../../../src/libs/auth/bootstrap.js';
import { readForm } from '../../../../../src/libs/forms/index.js';

const debug = debugSetup('app/src/modules/auth/routes/private-login-api');

const INVALID = 'Invalid email or password';
const LOCKED = 'Too many attempts, try again later';

const limiter = auth.createRateLimiter();

function render(res, status, error, email = '') {
  return res.status(status).render('privateLogin', {
    layout: 'layouts/layoutPrivate',
    error,
    email
  });
}

// Never log the password, or the email and password together.
async function privateLoginApi(req, res, next) {
  try {
    const fields = await readForm(req);
    const email = normalizeEmail(fields.email || '');
    const password = typeof fields.password === 'string' ? fields.password : '';

    if (!email || !password) {
      return render(res, 401, INVALID, email);
    }

    const key = `${req.ip}|${email}`;

    if (limiter.isBlocked(key)) {
      debug('rate limited');
      return render(res, 429, LOCKED, email);
    }

    const db = req.app.get('DB');
    const user = await db.getOneBy('user', 'email', email);
    const ok = user
      ? await auth.verifyPassword(password, user.password)
      : await auth.verifyDummyPassword(password);

    if (!user || !ok) {
      limiter.recordFailure(key);
      debug('login failed');
      return render(res, 401, INVALID, email);
    }

    limiter.reset(key);
    await auth.createAuth(req, res, user.id);
    debug('login ok');
    res.redirect('/admin');
  } catch (err) {
    debug('login error', err.message);
    next(err);
  }
}

export default privateLoginApi;
