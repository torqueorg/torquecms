import debugSetup from 'debug';
import { notifyChange } from '../notifyChange.js';

async function adminRemoveOne(req, res, next, dbTable) {
  const debug = debugSetup(`app/src/${dbTable.name}/routes/admin/removeOne`);

  try {
    const db = req.app.get('DB');
    const { id } = req.params;
    const item = await db.getOne(dbTable.name, id);

    debug('item', item);

    if (!item) {
      return res.status(404).render('error', { message: 'Not found' });
    }

    await db.removeOne(dbTable.name, id);
    notifyChange(dbTable, 'remove', id);

    res.redirect(`/admin/${dbTable.name}`);
  } catch (err) {
    debug(err);
    res.status(500).render('error', { message: err.message });
  }
}

export default adminRemoveOne;
