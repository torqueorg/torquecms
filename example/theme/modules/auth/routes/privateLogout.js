import debugSetup from 'debug';

const debug = debugSetup('app/src/modules/auth/routes/private-logout');

async function privateLogout(req, res, next) {
  try {
    debug('logout page');
    res.render('privateLogout', { layout: 'layouts/layoutPrivate' });
  } catch (err) {
    next(err);
  }
}

export default privateLogout;
