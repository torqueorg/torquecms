import debugSetup from 'debug';
import { COOKIE_NAME, LOGIN_PATH, isSessionId } from './session.js';

const debug = debugSetup('app/src/libs/auth/verifyAuth');

// Keep secrets out of req.user and res.locals.user.
export function publicUser(user) {
  const { password, recoveryToken, ...safe } = user;

  return safe;
}

function verifyAuth() {
  return async function (req, res, next) {
    try {
      const sessionId = req.signedCookies && req.signedCookies[COOKIE_NAME];

      if (!isSessionId(sessionId)) {
        return res.redirect(LOGIN_PATH);
      }

      const db = req.app.get('DB');
      const session = await db.getOne('auth', sessionId);

      if (!session) {
        return res.redirect(LOGIN_PATH);
      }

      if (!(Date.parse(session.expire) > Date.now())) {
        await db.removeOne('auth', sessionId);
        return res.redirect(LOGIN_PATH);
      }

      const user = await db.getOne('user', session.userId);

      if (!user) {
        await db.removeOne('auth', sessionId);
        return res.redirect(LOGIN_PATH);
      }

      req.user = publicUser(user);
      res.locals.user = req.user;
      next();
    } catch (err) {
      debug('verify error', err.message);
      next(err);
    }
  };
}

export default verifyAuth;
