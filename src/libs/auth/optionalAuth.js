import debugSetup from 'debug';
import { COOKIE_NAME, isSessionId } from './session.js';
import { publicUser } from './verifyAuth.js';

const debug = debugSetup('app/src/libs/auth/optionalAuth');

// Sets res.locals.user when a valid session cookie exists. It never redirects
// and never blocks: public pages still render for anonymous visitors.
function optionalAuth() {
  return async function (req, res, next) {
    try {
      const sessionId = req.signedCookies && req.signedCookies[COOKIE_NAME];

      if (!isSessionId(sessionId)) {
        return next();
      }

      const db = req.app.get('DB');
      const session = await db.getOne('auth', sessionId);

      if (!session || !(Date.parse(session.expire) > Date.now())) {
        return next();
      }

      const user = await db.getOne('user', session.userId);

      if (user) {
        req.user = publicUser(user);
        res.locals.user = req.user;
      }

      next();
    } catch (err) {
      // A failed lookup must not break a public page. Render it anonymously.
      debug('optional auth error', err.message);
      next();
    }
  };
}

export default optionalAuth;
