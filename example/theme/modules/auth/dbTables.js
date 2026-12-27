export default [
  {
    name: 'auth',
    crud: false,
    fields: [
      {
        name: 'userId',
        type: 'TEXT',
        params: ['NOT', 'NULL']
      },
      {
        name: 'expire',
        type: 'TEXT',
        params: ['NOT', 'NULL']
      }
    ]
  }
];
