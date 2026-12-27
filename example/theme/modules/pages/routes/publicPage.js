import debugSetup from 'debug';
import { isReservedSlug } from '../../../../../src/libs/slug.js';
import { findPublishedPage } from '../queries.js';

const debug = debugSetup('app/example/theme/modules/pages/publicPage');

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Public page at /<slug>/. Anything that is not a published page goes to next(),
// so the 404 handler and static files behave as before.
async function publicPage(req, res, next) {
  const { slug } = req.params;

  if (!SLUG.test(slug) || isReservedSlug(slug)) {
    return next();
  }

  try {
    const db = req.app.get('DB');
    const page = await findPublishedPage(db, slug);

    debug('slug', slug, page ? 'found' : 'missing');

    if (!page) {
      return next();
    }

    res.render('publicPage', {
      layout: 'layouts/layoutBase',
      title: page.title,
      page
    });
  } catch (err) {
    next(err);
  }
}

export default publicPage;
