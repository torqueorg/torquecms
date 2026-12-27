import debugSetup from 'debug';
import auth from '../../../../../src/libs/auth/index.js';

const debug = debugSetup('app/src/modules/auth/routes/private-logout-api');

async function privateLogoutApi(req, res, next) {
  try {
    await auth.destroyAuth(req, res);
    debug('logged out');
    res.redirect('/admin/auth/login');
  } catch (err) {
    next(err);
  }
}

export default privateLogoutApi;
