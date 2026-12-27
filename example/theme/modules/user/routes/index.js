import privateGetUsers from './privateGetUsers.js';
import privateUpdateUserApi from './privateUpdateUserApi.js';

export default [
  {
    method: 'get',
    path: '/getUsers',
    isPrivate: true,
    callback: privateGetUsers
  },
  {
    method: 'post',
    path: '/updateUsers',
    isPrivate: true,
    callback: privateUpdateUserApi
  }
];
