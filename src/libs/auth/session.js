// Shared cookie and session settings for login, verify and logout.
export const COOKIE_NAME = 'ts';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const LOGIN_PATH = '/admin/auth/login';

const SESSION_ID = /^[0-9a-f]{64}$/;

export function isSessionId(value) {
  return typeof value === 'string' && SESSION_ID.test(value);
}

export function isSecureRequest(req) {
  return !!req.secure || process.env.NODE_ENV === 'production';
}

export function cookieOptions(req) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(req),
    path: '/'
  };
}
