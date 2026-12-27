import { randomBytes } from 'node:crypto';
import { v7 as uuid } from 'uuid';
import { COOKIE_NAME, SESSION_TTL_MS, cookieOptions } from './session.js';

// Creates a server-side session row and sets the signed cookie. The session
// id is random; it is not derived from the user id.
async function createAuth(req, res, userId) {
  const db = req.app.get('DB');
  const sessionId = randomBytes(32).toString('hex');
  const now = new Date();
  const expire = new Date(now.getTime() + SESSION_TTL_MS).toISOString();
  const stamp = now.toISOString();

  await db.addOne('auth', {
    id: sessionId,
    userId,
    created: stamp,
    modified: stamp,
    expire
  });

  res.cookie(COOKIE_NAME, sessionId, {
    ...cookieOptions(req),
    signed: true,
    maxAge: SESSION_TTL_MS
  });

  return sessionId;
}

export default createAuth;
