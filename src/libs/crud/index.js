import path, { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import adminAddApi from './routes/adminAddApi.js';
import adminAddOne from './routes/adminAddOne.js';
import adminEdit from './routes/adminEdit.js';
import adminGetList from './routes/adminGetList.js';
import adminGetOne from './routes/adminGetOne.js';
import adminUpdateOne from './routes/adminUpdateOne.js';
import adminRemoveOne from './routes/adminRemoveOne.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Order matters: /add and /:id/edit must be registered before /:id.
// Browser forms only send GET and POST, so update and delete use POST.
// PUT and DELETE are kept as aliases for API clients.
const crud = dbTable => {
  const base = `/admin/${dbTable.name}`;
  const route = (method, path, handler) => ({
    method,
    path,
    isPrivate: true,
    callback: function (req, res, next) {
      handler(req, res, next, dbTable);
    }
  });

  return [
    route('get', base, adminGetList),
    route('get', `${base}/add`, adminAddOne),
    route('post', `${base}/add`, adminAddApi),
    route('get', `${base}/:id/edit`, adminEdit),
    route('post', `${base}/:id`, adminUpdateOne),
    route('post', `${base}/:id/delete`, adminRemoveOne),
    route('put', `${base}/:id`, adminUpdateOne),
    route('delete', `${base}/:id`, adminRemoveOne),
    route('get', `${base}/:id`, adminGetOne)
  ];
};

export default {
  // routes: routes,
  views: path.join(__dirname, 'views'),
  assets: path.join(__dirname, 'assets'),
  crud,
  fields: [
    {
      name: '_id',
      type: 'INTEGER',
      params: ['PRIMARY', 'KEY', 'AUTOINCREMENT']
    },
    {
      name: 'id',
      type: 'TEXT',
      params: ['UNIQUE', 'NOT', 'NULL']
    },
    {
      name: 'created',
      type: 'TEXT',
      params: ['NOT', 'NULL']
    },
    {
      name: 'modified',
      type: 'TEXT',
      params: ['NOT', 'NULL']
    }
  ]
};
