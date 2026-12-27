import debugSetup from 'debug';
import { v7 as uuid } from 'uuid';
import {
  collectValues,
  editableFields,
  fillSlugs,
  uniqueConstraintError,
  validate,
  validateUnique
} from '../fields.js';
import { readForm } from '../../forms/index.js';
import { notifyChange } from '../notifyChange.js';

function renderForm(res, dbTable, item, errors) {
  return res.status(400).render('adminForm', {
    layout: 'layouts/layoutPrivate',
    title: dbTable.name,
    table: dbTable.name,
    fields: editableFields(dbTable),
    item,
    errors,
    isEdit: false
  });
}

async function adminAddApi(req, res, next, dbTable) {
  const debug = debugSetup(`app/src/${dbTable.name}/routes/admin/addApi`);
  let values = {};

  try {
    const db = req.app.get('DB');
    const fieldsSingle = await readForm(req);
    values = collectValues(dbTable, fieldsSingle);
    await fillSlugs(db, dbTable, values);

    const errors = validate(dbTable, values);

    if (!errors.length) {
      errors.push(...(await validateUnique(db, dbTable, values)));
    }

    debug('errors', errors);

    if (errors.length) {
      return renderForm(res, dbTable, values, errors);
    }

    const now = new Date().toISOString();

    const id = uuid();

    await db.addOne(dbTable.name, {
      id,
      ...values,
      created: now,
      modified: now
    });
    notifyChange(dbTable, 'add', id);

    res.redirect(`/admin/${dbTable.name}`);
  } catch (err) {
    debug(err);

    // A concurrent insert can pass validateUnique and still hit the DB constraint.
    const message = uniqueConstraintError(dbTable, err);

    if (message) {
      return renderForm(res, dbTable, values, [message]);
    }

    res.status(500).render('error', { message: err.message });
  }
}

export default adminAddApi;
