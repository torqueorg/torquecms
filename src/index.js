import debugSetup from 'debug';
import express from 'express';
import http from 'http';
import https from 'https';
import createError from 'http-errors';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import cookieParser from 'cookie-parser';
import expressLayouts from 'express-ejs-layouts';
import onHeaders from 'on-headers';
import net from 'net';
import killPort from 'kill-port';

import routing from './libs/routing/index.js';
import normalizePort from './libs/normalizePort/index.js';
import dbs from './libs/db/index.js';
import auth from './libs/auth/index.js';
import {
  assertMinLength,
  DEFAULT_MIN_LENGTH
} from './libs/auth/passwordPolicy.js';
import crud from './libs/crud/index.js';
import { createUploadHandler, resolveUploadsDir } from './libs/uploads/index.js';
import { csrfProtection } from './libs/csrf/index.js';

import themeDefault from './theme/index.js';

const __dirname = import.meta.dirname;
const require = createRequire(import.meta.url);
const QUILL_DIST = path.join(
  path.dirname(require.resolve('quill/package.json')),
  'dist'
);
const debug = debugSetup('app/src/index');

export const GENERIC_ERROR_MESSAGE = 'Something went wrong';

function isPortInUse(port) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();

    server.once('error', function (err) {
      if (err.code === 'EADDRINUSE') {
        return resolve(true);
      }

      reject(err);
    });

    server.once('listening', function () {
      server.close();
      resolve(false);
    });

    server.listen(port);
  });
}

// options.config (from src/libs/config loadConfig) is optional. When it is
// given, its values are the defaults for port, host, dbPath, uploadsDir, secret,
// trustProxy, allowed origins and the admin account. Explicit options still win.
// Without config, the library defaults are unchanged.
function start(optionsStart = {}) {
  const config = optionsStart.config || null;
  const optionsDefault = {
    port: config ? config.port : '4444',
    // undefined (no config): listen on all interfaces, as before.
    host: config ? config.host : undefined,
    dbPath: config ? config.dbPath : path.join(__dirname, 'data.db'),
    theme: themeDefault,
    modules: [],
    options: {},
    secret: config ? config.secret : undefined,
    uploadsDir: config ? config.uploadsDir : undefined,
    // Express `trust proxy`: false (default), a hop count, or true.
    trustProxy: config ? config.trustProxy : false,
    // true (default), false, or { allowedOrigins, trustProxy }.
    csrf: true,
    // Minimum length for new passwords (first admin, create-user). 8 to 128.
    passwordMinLength: config ? config.minPasswordLength : DEFAULT_MIN_LENGTH
  };
  const options = {};

  Object.keys(optionsDefault).forEach(key => {
    if (key === 'csrf') {
      // Not `||`: csrf: false must stay false.
      options.csrf =
        optionsStart.csrf === undefined ? optionsDefault.csrf : optionsStart.csrf;
    } else if (key === 'theme') {
      options.theme = {
        views: []
      };

      Object.keys(optionsDefault.theme).forEach(themeKey => {
        if (optionsStart.theme && optionsStart.theme[themeKey]) {
          options.theme[themeKey] = optionsStart.theme[themeKey];
        } else {
          options.theme[themeKey] = optionsDefault.theme[themeKey];
        }
      });
    } else {
      options[key] = optionsStart[key] || optionsDefault[key];
    }
  });

  // Throws RangeError for a bad value, before the server or database start.
  assertMinLength(options.passwordMinLength);

  const app = express();
  const server =
    options.options && options.options.SSL
      ? https.createServer(
          {
            key: options.options.SSL.key,
            cert: options.options.SSL.cert
          },
          app
        )
      : http.createServer(app);
  // Default: an uploads folder next to the database file (see resolveUploadsDir).
  if (optionsStart.uploadsDir) {
    options.uploadsDir = path.resolve(optionsStart.uploadsDir);
  } else if (config) {
    options.uploadsDir = config.uploadsDir;
  } else {
    options.uploadsDir = resolveUploadsDir(options.dbPath);
  }
  fs.mkdirSync(options.uploadsDir, { recursive: true });

  const router = express.Router();
  const views = [];
  const assets = [];
  const dbSchemas = [];

  if (crud.views) {
    views.push(crud.views);
  }

  if (crud.assets) {
    assets.push(crud.assets);
  }

  // Theme
  if (options.theme.views) {
    options.theme.views.forEach(view => views.push(view));
  }

  if (options.theme.assets) {
    assets.push(options.theme.assets);
  }

  if (options.theme.dbTables) {
    dbSchemas.push(
      ...options.theme.dbTables.map(dbTable => ({
        name: dbTable.name,
        crud: dbTable.crud,
        onChange: dbTable.onChange,
        fields: [...crud.fields, ...dbTable.fields]
      }))
    );
  }

  if (options.theme.routes && options.theme.routes.length) {
    options.theme.routes.forEach(function (route) {
      const middlewares = [];

      // Private routes need a session. Public routes only read it, if present.
      middlewares.push(
        route.isPrivate ? auth.verifyAuth() : auth.optionalAuth()
      );

      routing({
        app: router,
        method: route.method,
        path: route.path,
        middlewares,
        callback: route.callback
      });
    });
  }

  // Image uploads for the rich text editor. Login required.
  routing({
    app: router,
    method: 'post',
    path: '/admin/uploads',
    middlewares: [auth.verifyAuth()],
    callback: createUploadHandler({ uploadsDir: options.uploadsDir })
  });

  dbSchemas.forEach(dbTable => {
    // Tables with crud: false (auth, user) get no generic admin routes.
    if (dbTable.crud === false) {
      return;
    }

    const routes = crud.crud(dbTable);

    routes.forEach(route => {
      const middlewares = [];

      if (route.isPrivate) {
        middlewares.push(auth.verifyAuth());
      }

      routing({
        app: router,
        method: route.method,
        path: route.path,
        middlewares,
        callback: route.callback
      });
    });
  });

  if (options.options && options.options.staticPaths) {
    options.options.staticPaths.forEach(function (staticPath) {
      app.use(staticPath.path, express.static(staticPath.folder));
    });
  }

  const port = normalizePort(options.port || '4444');
  const db = new dbs['sqlite'](options.dbPath, dbSchemas);
  const secret = auth.loadSecret({
    secret: options.secret,
    dbPath: options.dbPath,
    secretFile: config ? config.secretFile : undefined
  });

  app.set('port', port);
  app.set('DB', db);
  // Behind a reverse proxy, this makes req.ip, req.protocol and req.hostname
  // come from the X-Forwarded-* headers of the trusted hops.
  app.set('trust proxy', options.trustProxy);

  app.set('views', views);
  app.set('view engine', 'ejs');
  app.set('layout', 'layouts/layoutBase');

  app.use(express.json());
  app.use(express.urlencoded({ extended: false }));
  app.use(cookieParser(secret));

  // CSRF: header checks on POST, PUT, PATCH, DELETE. Runs before every route.
  if (options.csrf !== false) {
    const csrfOptions = options.csrf === true ? {} : options.csrf;
    // With config, its origins replace the env read (config already parsed it).
    const envOrigins = config
      ? config.allowedOrigins
      : (process.env.TORQUE_ALLOWED_ORIGINS || '')
          .split(',')
          .map(origin => origin.trim())
          .filter(Boolean);

    app.use(
      csrfProtection({
        allowedOrigins: [
          ...(csrfOptions.allowedOrigins || []),
          ...envOrigins
        ],
        // Same value as app `trust proxy`, unless the csrf option sets it.
        trustProxy:
          csrfOptions.trustProxy !== undefined
            ? csrfOptions.trustProxy
            : Boolean(options.trustProxy)
      })
    );
  }

  app.use(async function (req, res, next) {
    // TODO: include IP to debug
    // const ip =
    //   req.ip ||
    //   req._remoteAddress ||
    //   (req.connection && req.connection.remoteAddress) ||
    //   undefined;
    const startAt = process.hrtime();

    onHeaders(res, function onHeaders() {
      const diff = process.hrtime(startAt);
      // TODO: include timestamp to debug
      // const time = diff[0] * 1e3 + diff[1] * 1e-6;

      // debug(
      //   'middleware',
      //   ip,
      //   req.method,
      //   req.baseUrl,
      //   req.originalUrl || req.url,
      //   res.statusCode,
      //   time.toFixed(3) + 'ms'
      // );
    });

    req.__dirname = __dirname;
    req.__options = { ...options.options };
    res.locals.modules = dbSchemas;
    res.locals.currentPath = req.path;

    next();
  });
  app.use('/files', express.static(path.join(__dirname, '..', 'files')));
  // Editor assets (Quill) are served from the package, never from a CDN.
  app.use(
    '/vendor/quill',
    express.static(QUILL_DIST, { index: false, dotfiles: 'deny' })
  );
  app.use(
    '/uploads',
    express.static(options.uploadsDir, {
      index: false,
      dotfiles: 'deny',
      setHeaders: res => res.setHeader('X-Content-Type-Options', 'nosniff')
    })
  );

  if (assets && assets.length) {
    assets.forEach(function (asset) {
      app.use('/', express.static(asset));
    });
  }

  app.use(expressLayouts);
  app.use(router);
  app.use(function (req, res, next) {
    next(createError(404));
  });

  app.use(function (err, req, res, next) {
    const status = err.status || 500;
    const production = process.env.NODE_ENV === 'production';
    const hideDetails = production && status >= 500;

    if (hideDetails) {
      // Server side only: method and path, never headers, cookies or body.
      console.error(`[error] ${req.method} ${req.path} ${status}`, err);
    }

    // Production 500: a generic message. Development output is unchanged.
    res.locals.message = hideDetails ? GENERIC_ERROR_MESSAGE : err.message;
    res.locals.error =
      process.env.NODE_ENV === 'development' ? err : {};
    res.status(status);
    res.render('error');
  });

  return new Promise((resolve, reject) => {
    // Wait for the database before the first admin check and before listen.
    // The server must not accept requests until the schema is ready.
    db.ready
      .then(() =>
        auth.ensureAdmin(db, {
          email: config ? config.adminEmail : process.env.ADMIN_EMAIL,
          password: config ? config.adminPassword : process.env.ADMIN_PASSWORD,
          minLength: options.passwordMinLength,
          log: console.log
        })
      )
      .then(() => isPortInUse(port))
      .then(async function (isInUse) {
        if (isInUse) {
          if (options.forcePort) {
            await killPort(port);
          } else {
            debug(`Port ${port} is in use; set options.forcePort: true to kill it`);
          }
        }

        if (options.host) {
          server.listen(port, options.host);
        } else {
          server.listen(port);
        }
      })
      .catch(function (err) {
        console.error(err);
        reject(err);
      });

    server.on('error', function (error) {
      if (error.syscall !== 'listen') {
        reject(error);
        throw error;
      }

      const bind = typeof port === 'string' ? 'Pipe ' + port : 'Port ' + port;

      switch (error.code) {
        case 'EACCES':
          console.error(bind + ' requires elevated privileges');
          process.exit(1);
          break;
        case 'EADDRINUSE':
          console.error(bind + ' is already in use');
          process.exit(1);
          break;
        default:
          reject(error);
          throw error;
      }
    });

    server.on('listening', function () {
      const addr = server.address();
      const bind =
        typeof addr === 'string' ? 'pipe ' + addr : 'port ' + addr.port;
      debug('Listening on ' + bind);
      resolve({ app, server, db, port });
    });
  });
}

export default start;
