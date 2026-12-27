import { listPublishedPages } from '../modules/pages/queries.js';

async function publicHome(req, res, next) {
  try {
    const db = req.app.get('DB');
    const pages = await listPublishedPages(db);

    res.render('publicIndex', {
      title: 'EXAMPLE',
      pages
    });
  } catch (err) {
    next(err);
  }
}

export default publicHome;
