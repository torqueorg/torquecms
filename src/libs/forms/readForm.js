import parseForm from './parse.js';

// src/index.js runs express.urlencoded() before the router. For urlencoded
// forms that already consumed the request stream, so formidable would hang.
// Reuse req.body in that case; otherwise parse with formidable (multipart).
async function readForm(req) {
  if (req.body !== undefined) {
    return Object.fromEntries(
      Object.entries(req.body).map(([key, value]) => [
        key,
        Array.isArray(value) ? value[0] : value
      ])
    );
  }

  const { fieldsSingle } = await parseForm(req);

  return fieldsSingle;
}

export default readForm;
