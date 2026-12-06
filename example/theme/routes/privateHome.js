async function privateHome(req, res, next) {
  try {
    res.render('privateIndex', { layout: 'layouts/layoutPrivate' });
  } catch (err) {
    res.send(err);
  }
}

export default privateHome;
