import debugSetup from 'debug';
import { editableFields } from '../fields.js';
import { stripHtml } from '../../html/sanitize.js';

const PREVIEW_LENGTH = 80;

function preview(value) {
  const text = value === undefined || value === null ? '' : String(value);

  return text.length > PREVIEW_LENGTH
    ? `${text.slice(0, PREVIEW_LENGTH)}...`
    : text;
}

async function adminGetList(req, res, next, dbTable) {
  const debug = debugSetup(`app/src/${dbTable.name}/routes/admin/getList`);

  try {
    const db = req.app.get('DB');
    const list = await db.get(dbTable.name);
    const fields = editableFields(dbTable);
    const hasSlug = fields.some(field => field.name === 'slug');

    debug('list', list.length);

    res.render('adminGetList', {
      layout: 'layouts/layoutPrivate',
      title: dbTable.name,
      table: dbTable.name,
      fields,
      rows: list.map((item, index) => ({
        num: index + 1,
        id: item.id,
        created: item.created,
        modified: item.modified,
        // Public URL of a row with a slug, e.g. /about/ for a page.
        viewHref:
          hasSlug && item.slug
            ? `/${encodeURIComponent(item.slug)}/`
            : undefined,
        cells: fields.map(field => ({
          checkbox: field.input === 'checkbox',
          checked: item[field.name] === '1',
          text: preview(
            field.input === 'richtext'
              ? stripHtml(item[field.name])
              : item[field.name]
          )
        }))
      }))
    });
  } catch (err) {
    debug(err);
    res.status(500).render('error', { message: err.message });
  }
}

export default adminGetList;
