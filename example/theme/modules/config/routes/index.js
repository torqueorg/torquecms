import config from './config.js';
import configApi from './configApi.js';

export default [
  {
    method: 'get',
    path: '/admin/modules/config',
    isPrivate: true,
    callback: config
  },
  {
    method: 'post',
    path: '/admin/modules/config',
    isPrivate: true,
    callback: configApi
  }
];
