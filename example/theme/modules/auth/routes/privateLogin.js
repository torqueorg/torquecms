import debugSetup from 'debug';

const debug = debugSetup('app/src/modules/auth/routes/private-login');

async function privateLogin(req, res, next) {
  try {
    debug('login');
    res.render('privateLogin', { layout: 'layouts/layoutPrivate' });
  } catch (err) {
    next(err);
  }
}

export default privateLogin;
