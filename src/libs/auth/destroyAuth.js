import { COOKIE_NAME, cookieOptions, isSessionId } from './session.js';

// Deletes the server-side session for this request (if any) and clears the
// cookie in the browser.
async function destroyAuth(req, res) {
  const db = req.app.get('DB');
  const sessionId = req.signedCookies && req.signedCookies[COOKIE_NAME];

  if (isSessionId(sessionId)) {
    await db.removeOne('auth', sessionId);
  }

  res.clearCookie(COOKIE_NAME, cookieOptions(req));
}

export default destroyAuth;
