import publicPage from './publicPage.js';

/* Public. Registered last so it never runs before the admin routes. */
export default [
  {
    method: 'get',
    path: '/:slug',
    isPrivate: false,
    callback: publicPage
  }
];
