/* Private */
import privateChangePassword from './privateChangePassword.js';
import privateForgotPassword from './privateForgotPassword.js';
import privateLogin from './privateLogin.js';
import privateLoginApi from './privateLoginApi.js';
import privateLogout from './privateLogout.js';
import privateLogoutApi from './privateLogoutApi.js';
import privatePasswordRecovery from './privatePasswordRecovery.js';

export default [
  {
    method: 'get',
    path: '/admin/auth/login',
    isPrivate: false,
    callback: privateLogin
  },
  {
    method: 'post',
    path: '/admin/auth/login',
    isPrivate: false,
    callback: privateLoginApi
  },
  {
    method: 'get',
    path: '/admin/auth/logout',
    isPrivate: true,
    callback: privateLogout
  },
  {
    method: 'post',
    path: '/admin/auth/logout',
    isPrivate: true,
    callback: privateLogoutApi
  },
  {
    method: 'get',
    path: '/admin/auth/forgot-password',
    isPrivate: true,
    callback: privateForgotPassword
  },
  {
    method: 'get',
    path: '/admin/auth/change-password',
    isPrivate: true,
    callback: privateChangePassword
  },
  {
    method: 'get',
    path: '/admin/auth/password-recovery',
    isPrivate: true,
    callback: privatePasswordRecovery
  }
];
