import { csrfProtection, isSameOriginRequest, parseOrigin } from './index.js';

// Fake Express request. Header names are matched case-insensitively.
function fakeReq({
  method = 'POST',
  path = '/admin/things',
  protocol = 'http',
  headers = {}
} = {}) {
  const lower = {};

  Object.entries(headers).forEach(([name, value]) => {
    lower[name.toLowerCase()] = value;
  });

  return {
    method,
    path,
    protocol,
    get: name => lower[name.toLowerCase()]
  };
}

// Hand-written spy. The existing tests do not use jest globals.
function spy() {
  const fn = (...args) => {
    fn.calls.push(args);
    return fn.result;
  };

  fn.calls = [];
  fn.result = undefined;

  return fn;
}

function fakeRes() {
  const res = {
    statusCode: 200,
    body: undefined,
    rendered: undefined
  };

  res.status = code => {
    res.statusCode = code;
    return res;
  };
  res.json = body => {
    res.body = body;
    return res;
  };
  res.render = (view, locals) => {
    res.rendered = { view, locals };
    return res;
  };

  return res;
}

const HOST = 'app.test:8080';
const OWN = 'http://app.test:8080';

describe('parseOrigin', () => {
  it('returns scheme, host, and port, and drops the path', () => {
    expect(parseOrigin('https://Example.com/a/b?q=1')).toBe(
      'https://example.com'
    );
    expect(parseOrigin('http://a.test:80')).toBe('http://a.test');
  });

  it('returns null for "null", junk, and non-http schemes', () => {
    expect(parseOrigin('null')).toBeNull();
    expect(parseOrigin('not a url')).toBeNull();
    expect(parseOrigin('ftp://a.test')).toBeNull();
    expect(parseOrigin('')).toBeNull();
    expect(parseOrigin(undefined)).toBeNull();
  });
});

describe('isSameOriginRequest', () => {
  it('allows a POST with the same Origin', () => {
    const req = fakeReq({ headers: { host: HOST, origin: OWN } });

    expect(isSameOriginRequest(req).allowed).toBe(true);
  });

  it('rejects a POST with a foreign Origin', () => {
    const req = fakeReq({
      headers: { host: HOST, origin: 'http://evil.example' }
    });

    expect(isSameOriginRequest(req)).toEqual({
      allowed: false,
      reason: 'origin mismatch'
    });
  });

  it('rejects Origin: null', () => {
    const req = fakeReq({ headers: { host: HOST, origin: 'null' } });

    expect(isSameOriginRequest(req)).toEqual({
      allowed: false,
      reason: 'origin null'
    });
  });

  it('rejects a same-host Origin with a different port', () => {
    const req = fakeReq({
      headers: { host: HOST, origin: 'http://app.test:9999' }
    });

    expect(isSameOriginRequest(req).allowed).toBe(false);
  });

  it('uses req.protocol, so https requests need an https Origin', () => {
    const req = fakeReq({
      protocol: 'https',
      headers: { host: 'app.test', origin: 'http://app.test' }
    });

    expect(isSameOriginRequest(req).allowed).toBe(false);
    expect(
      isSameOriginRequest(
        fakeReq({
          protocol: 'https',
          headers: { host: 'app.test', origin: 'https://app.test' }
        })
      ).allowed
    ).toBe(true);
  });

  it('Sec-Fetch-Site cross-site is rejected even when Origin looks fine', () => {
    const req = fakeReq({
      headers: { host: HOST, origin: OWN, 'sec-fetch-site': 'cross-site' }
    });

    expect(isSameOriginRequest(req)).toEqual({
      allowed: false,
      reason: 'sec-fetch-site cross-site'
    });
  });

  it('Sec-Fetch-Site same-site is rejected', () => {
    const req = fakeReq({
      headers: { host: HOST, 'sec-fetch-site': 'same-site' }
    });

    expect(isSameOriginRequest(req).allowed).toBe(false);
  });

  it('Sec-Fetch-Site same-origin and none are allowed', () => {
    for (const value of ['same-origin', 'none']) {
      const req = fakeReq({
        headers: { host: HOST, 'sec-fetch-site': value }
      });

      expect(isSameOriginRequest(req).allowed).toBe(true);
    }
  });

  it('Sec-Fetch-Site takes priority over a bad Origin', () => {
    const req = fakeReq({
      headers: {
        host: HOST,
        origin: 'http://evil.example',
        'sec-fetch-site': 'same-origin'
      }
    });

    expect(isSameOriginRequest(req).allowed).toBe(true);
  });

  it('an unknown Sec-Fetch-Site value is rejected', () => {
    const req = fakeReq({
      headers: { host: HOST, 'sec-fetch-site': 'weird' }
    });

    expect(isSameOriginRequest(req).allowed).toBe(false);
  });

  it('falls back to Referer when Origin is absent', () => {
    const ok = fakeReq({
      headers: { host: HOST, referer: `${OWN}/admin/pages` }
    });
    const bad = fakeReq({
      headers: { host: HOST, referer: 'http://evil.example/page' }
    });

    expect(isSameOriginRequest(ok)).toEqual({
      allowed: true,
      reason: 'referer match'
    });
    expect(isSameOriginRequest(bad)).toEqual({
      allowed: false,
      reason: 'referer mismatch'
    });
  });

  it('allows a request with no browser headers (curl, server-to-server)', () => {
    const req = fakeReq({ headers: { host: HOST } });

    expect(isSameOriginRequest(req)).toEqual({
      allowed: true,
      reason: 'no browser headers'
    });
  });

  it('honors allowedOrigins for Origin, Referer, and Sec-Fetch-Site', () => {
    const allowedOrigins = ['https://admin.partner.example/path'];
    const opts = { allowedOrigins };

    expect(
      isSameOriginRequest(
        fakeReq({
          headers: { host: HOST, origin: 'https://admin.partner.example' }
        }),
        opts
      ).allowed
    ).toBe(true);

    expect(
      isSameOriginRequest(
        fakeReq({
          headers: {
            host: HOST,
            referer: 'https://admin.partner.example/x'
          }
        }),
        opts
      ).allowed
    ).toBe(true);

    expect(
      isSameOriginRequest(
        fakeReq({
          headers: {
            host: HOST,
            origin: 'https://admin.partner.example',
            'sec-fetch-site': 'cross-site'
          }
        }),
        opts
      ).allowed
    ).toBe(true);

    // Not in the list: still rejected.
    expect(
      isSameOriginRequest(
        fakeReq({
          headers: {
            host: HOST,
            origin: 'https://other.example',
            'sec-fetch-site': 'cross-site'
          }
        }),
        opts
      ).allowed
    ).toBe(false);
  });

  it('throws on an invalid allowedOrigins entry', () => {
    expect(() =>
      isSameOriginRequest(fakeReq({ headers: { host: HOST } }), {
        allowedOrigins: ['not a url']
      })
    ).toThrow(TypeError);
  });

  it('trustProxy uses X-Forwarded-Host for our own origin', () => {
    const req = fakeReq({
      protocol: 'https',
      headers: {
        host: 'internal:3000',
        'x-forwarded-host': 'public.example, other.example',
        origin: 'https://public.example'
      }
    });

    expect(isSameOriginRequest(req, { trustProxy: true }).allowed).toBe(true);
    expect(isSameOriginRequest(req, { trustProxy: false }).allowed).toBe(false);
  });
});

describe('csrfProtection middleware', () => {
  let warnSpy;
  let savedWarn;

  beforeEach(() => {
    warnSpy = spy();
    savedWarn = console.warn;
    console.warn = warnSpy;
  });

  afterEach(() => {
    console.warn = savedWarn;
  });

  it('always lets GET, HEAD, and OPTIONS through, even with a foreign Origin', () => {
    const middleware = csrfProtection();

    for (const method of ['GET', 'HEAD', 'OPTIONS']) {
      const next = spy();
      const res = fakeRes();

      middleware(
        fakeReq({
          method,
          headers: { host: HOST, origin: 'http://evil.example' }
        }),
        res,
        next
      );

      expect(next.calls.length).toBe(1);
      expect(res.statusCode).toBe(200);
    }

    expect(warnSpy.calls.length).toBe(0);
  });

  it('applies to POST, PUT, PATCH, and DELETE', () => {
    const middleware = csrfProtection();

    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const next = spy();
      const res = fakeRes();

      middleware(
        fakeReq({
          method,
          headers: { host: HOST, origin: 'http://evil.example' }
        }),
        res,
        next
      );

      expect(next.calls.length).toBe(0);
      expect(res.statusCode).toBe(403);
    }
  });

  it('passes a same-origin POST to the next handler', () => {
    const middleware = csrfProtection();
    const next = spy();
    const res = fakeRes();

    middleware(fakeReq({ headers: { host: HOST, origin: OWN } }), res, next);

    expect(next.calls.length).toBe(1);
    expect(res.rendered).toBeUndefined();
  });

  it('responds 403 with a generic HTML error for a browser form post', () => {
    const middleware = csrfProtection();
    const res = fakeRes();

    middleware(
      fakeReq({
        headers: {
          host: HOST,
          origin: 'http://evil.example',
          accept: 'text/html'
        }
      }),
      res,
      spy()
    );

    expect(res.statusCode).toBe(403);
    expect(res.rendered).toEqual({
      view: 'error',
      locals: { message: 'Forbidden: cross-site request blocked' }
    });
    expect(res.body).toBeUndefined();
  });

  it('responds with a JSON 403 body for an API-style request', () => {
    const middleware = csrfProtection();
    const cases = [
      { headers: { accept: 'application/json' } },
      { headers: { 'x-requested-with': 'XMLHttpRequest' } },
      { path: '/admin/auth/loginApi', headers: {} }
    ];

    for (const extra of cases) {
      const res = fakeRes();

      middleware(
        fakeReq({
          path: extra.path,
          headers: {
            host: HOST,
            origin: 'http://evil.example',
            ...extra.headers
          }
        }),
        res,
        spy()
      );

      expect(res.statusCode).toBe(403);
      expect(res.body).toEqual({ error: 'Forbidden' });
      expect(res.rendered).toBeUndefined();
    }
  });

  it('logs one line with method, path, and reason, and no cookie or body', () => {
    const middleware = csrfProtection();

    middleware(
      fakeReq({
        method: 'POST',
        path: '/admin/things/1/delete',
        headers: {
          host: HOST,
          origin: 'http://evil.example',
          cookie: 'ts=secret-value'
        }
      }),
      fakeRes(),
      spy()
    );

    expect(warnSpy.calls.length).toBe(1);
    expect(warnSpy.calls[0][0]).toBe(
      '[csrf] 403 POST /admin/things/1/delete: origin mismatch'
    );
    expect(warnSpy.calls[0][0]).not.toContain('secret-value');
  });

  it('throws at creation time for a bad allowedOrigins entry', () => {
    expect(() => csrfProtection({ allowedOrigins: ['nope'] })).toThrow(
      TypeError
    );
  });

  it('passes a cross-origin POST when its Origin is in allowedOrigins', () => {
    const middleware = csrfProtection({
      allowedOrigins: ['https://admin.partner.example']
    });
    const next = spy();

    middleware(
      fakeReq({
        headers: {
          host: HOST,
          origin: 'https://admin.partner.example',
          'sec-fetch-site': 'cross-site'
        }
      }),
      fakeRes(),
      next
    );

    expect(next.calls.length).toBe(1);
  });
});
