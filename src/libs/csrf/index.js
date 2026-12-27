import debugSetup from 'debug';

const debug = debugSetup('app/src/libs/csrf');

// Header-based CSRF defense (OWASP "verify origin with standard headers" and
// Fetch Metadata). It needs no hidden form field, so templates do not change.
//
// Behind a reverse proxy, the host that the app sees must be the public host.
// Either set Express `trust proxy` (so req.protocol and X-Forwarded-Proto are
// right) or pass `allowedOrigins`. Otherwise a valid same-origin request can be
// rejected. This module does not change `trust proxy`.

export const FORBIDDEN_MESSAGE = 'Forbidden: cross-site request blocked';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

// Returns the origin (scheme, host, port) of an http(s) URL string, or null.
// The value 'null' (sent by sandboxed or privacy-sensitive contexts) is null.
export function parseOrigin(value) {
  if (typeof value !== 'string' || value === '') {
    return null;
  }

  try {
    const url = new URL(value);

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return null;
    }

    return url.origin;
  } catch {
    return null;
  }
}

// Validates the list at startup. A bad entry throws, so config mistakes show
// up at boot and not as silent 403 responses.
export function normalizeAllowedOrigins(list = []) {
  return new Set(
    list.map(entry => {
      const origin = parseOrigin(entry);

      if (!origin) {
        throw new TypeError(`csrf: invalid allowed origin "${entry}"`);
      }

      return origin;
    })
  );
}

// The origin the app sees for itself. It is built from req.protocol, which
// follows Express `trust proxy`. With trustProxy, X-Forwarded-Host is used first.
function ownOrigin(req, trustProxy) {
  const forwarded = trustProxy
    ? String(req.get('x-forwarded-host') || '')
        .split(',')[0]
        .trim()
    : '';
  const host = forwarded || req.get('host');

  if (!host) {
    return null;
  }

  return parseOrigin(`${req.protocol}://${host}`);
}

const verdict = (allowed, reason) => ({ allowed, reason });

// Pure decision function. It does not check the method (the middleware does).
// Returns { allowed: boolean, reason: string }.
//
// Order:
//  1. Sec-Fetch-Site: same-origin and none pass. cross-site and same-site fail
//     unless the Origin is in allowedOrigins.
//  2. Origin: must equal our own origin, or be in allowedOrigins. 'null' fails.
//  3. Referer: the same check on its origin.
//  4. No browser headers: allowed. curl and server-to-server clients send none.
//     This is safe because a browser always sends Sec-Fetch-Site, Origin, or
//     Referer on a cross-site unsafe request, and the session cookie is
//     SameSite=Lax, so a cross-site form post carries no session.
export function isSameOriginRequest(req, opts = {}) {
  const allowed = normalizeAllowedOrigins(opts.allowedOrigins);
  const trustProxy = !!opts.trustProxy;
  const sameAsOwnOrAllowed = (origin, own) =>
    origin === own || allowed.has(origin);

  const fetchSite = req.get('sec-fetch-site');

  if (fetchSite !== undefined) {
    const value = fetchSite.toLowerCase();

    if (value === 'same-origin' || value === 'none') {
      return verdict(true, `sec-fetch-site ${value}`);
    }

    if (value === 'cross-site' || value === 'same-site') {
      const origin = parseOrigin(req.get('origin'));

      if (origin && allowed.has(origin)) {
        return verdict(true, 'sec-fetch-site allowed origin');
      }

      return verdict(false, `sec-fetch-site ${value}`);
    }

    return verdict(false, 'sec-fetch-site unknown value');
  }

  const originHeader = req.get('origin');

  if (originHeader !== undefined) {
    if (originHeader === 'null') {
      return verdict(false, 'origin null');
    }

    const origin = parseOrigin(originHeader);

    if (!origin) {
      return verdict(false, 'origin invalid');
    }

    if (sameAsOwnOrAllowed(origin, ownOrigin(req, trustProxy))) {
      return verdict(true, 'origin match');
    }

    return verdict(false, 'origin mismatch');
  }

  const referer = req.get('referer');

  if (referer !== undefined) {
    const origin = parseOrigin(referer);

    if (!origin) {
      return verdict(false, 'referer invalid');
    }

    if (sameAsOwnOrAllowed(origin, ownOrigin(req, trustProxy))) {
      return verdict(true, 'referer match');
    }

    return verdict(false, 'referer mismatch');
  }

  return verdict(true, 'no browser headers');
}

function wantsJson(req) {
  const accept = req.get('accept') || '';

  return (
    accept.includes('application/json') ||
    req.get('x-requested-with') === 'XMLHttpRequest' ||
    /Api$/.test(req.path)
  );
}

export function csrfProtection({
  allowedOrigins = [],
  trustProxy = false
} = {}) {
  // Fail fast on a bad allowedOrigins entry.
  normalizeAllowedOrigins(allowedOrigins);

  const opts = { allowedOrigins: [...allowedOrigins], trustProxy };

  return function csrf(req, res, next) {
    if (SAFE_METHODS.has(req.method)) {
      return next();
    }

    const { allowed, reason } = isSameOriginRequest(req, opts);

    if (allowed) {
      return next();
    }

    // One line. No cookies, no body, no secrets. The path has no query string.
    console.warn(`[csrf] 403 ${req.method} ${req.path}: ${reason}`);
    debug('blocked', req.method, req.path, reason);

    if (wantsJson(req)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    return res.status(403).render('error', { message: FORBIDDEN_MESSAGE });
  };
}

export default csrfProtection;
