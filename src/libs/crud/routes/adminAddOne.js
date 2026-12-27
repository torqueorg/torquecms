import debugSetup from 'debug';
import { editableFields } from '../fields.js';

async function adminAddOne(req, res, next, dbTable) {
  const debug = debugSetup(`app/src/${dbTable.name}/routes/admin/addOne`);

  try {
    res.render('adminForm', {
      layout: 'layouts/layoutPrivate',
      title: dbTable.name,
      table: dbTable.name,
      fields: editableFields(dbTable),
      item: {},
      errors: [],
      isEdit: false
    });
  } catch (err) {
    debug(err);
    res.status(500).render('error', { message: err.message });
  }
}

export default adminAddOne;
