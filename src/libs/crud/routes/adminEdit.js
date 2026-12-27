import debugSetup from 'debug';
import { editableFields } from '../fields.js';

async function adminEdit(req, res, next, dbTable) {
  const debug = debugSetup(`app/src/${dbTable.name}/routes/admin/edit`);

  try {
    const db = req.app.get('DB');
    const { id } = req.params;
    const item = await db.getOne(dbTable.name, id);

    debug('item', item);

    if (!item) {
      return res.status(404).render('error', { message: 'Not found' });
    }

    res.render('adminForm', {
      layout: 'layouts/layoutPrivate',
      title: dbTable.name,
      table: dbTable.name,
      fields: editableFields(dbTable),
      item,
      errors: [],
      isEdit: true
    });
  } catch (err) {
    debug(err);
    res.status(500).render('error', { message: err.message });
  }
}

export default adminEdit;
