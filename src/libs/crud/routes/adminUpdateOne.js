import debugSetup from 'debug';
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
    isEdit: true
  });
}

async function adminUpdateOne(req, res, next, dbTable) {
  const debug = debugSetup(`app/src/${dbTable.name}/routes/admin/updateOne`);
  let item;
  let values = {};

  try {
    const db = req.app.get('DB');
    const { id } = req.params;

    item = await db.getOne(dbTable.name, id);

    debug('item', item);

    if (!item) {
      return res.status(404).render('error', { message: 'Not found' });
    }

    const fieldsSingle = await readForm(req);
    values = collectValues(dbTable, fieldsSingle);
    await fillSlugs(db, dbTable, values, id);

    const errors = validate(dbTable, values);

    if (!errors.length) {
      errors.push(...(await validateUnique(db, dbTable, values, id)));
    }

    debug('errors', errors);

    if (errors.length) {
      return renderForm(res, dbTable, { ...item, ...values }, errors);
    }

    await db.updateOne(dbTable.name, id, {
      ...values,
      modified: new Date().toISOString()
    });
    notifyChange(dbTable, 'update', id);

    res.redirect(`/admin/${dbTable.name}`);
  } catch (err) {
    debug(err);

    // A concurrent update can pass validateUnique and still hit the DB constraint.
    const message = uniqueConstraintError(dbTable, err);

    if (message) {
      return renderForm(res, dbTable, { ...item, ...values }, [message]);
    }

    res.status(500).render('error', { message: err.message });
  }
}

export default adminUpdateOne;
