import debugSetup from 'debug';

const debug = debugSetup('app/src/modules/user/routes/privateGetUsers');

async function privateGetUsers(req, res, next) {
  try {
    debug('get users');

    const db = req.app.get('DB');
    const rows = await db.get('user');
    // Never send credentials to the page.
    const users = rows.map(({ password, recoveryToken, ...safe }) => safe);

    debug('users', users);

    res.render('privateList', {
      layout: 'layouts/layoutPrivate',
      list: users
    });
  } catch (err) {
    debug(err);
    res.render('error', { error: err });
  }
}

export default privateGetUsers;
