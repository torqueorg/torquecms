import path, { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import routes from './routes/index.js';
import auth from './modules/auth/index.js';
import config from './modules/config/index.js';
import user from './modules/user/index.js';
import pages from './modules/pages/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

const mainTheme = {
  name: 'main-theme',
  type: 'theme',
  // pages.routes holds the public /:slug route. It must stay last.
  routes: [
    ...routes,
    ...auth.routes,
    ...config.routes,
    ...user.routes,
    ...pages.routes
  ],
  layouts: path.join(__dirname, 'views', 'layouts'),
  partials: path.join(__dirname, 'views', 'partials'),
  views: [path.join(__dirname, 'views'), auth.views, config.views, user.views],
  assets: path.join(__dirname, 'assets'),
  dbTables: [
    ...auth.dbTables,
    ...config.dbTables,
    ...user.dbTables,
    ...pages.dbTables
  ]
};

export default mainTheme;
