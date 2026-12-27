export default [
  {
    name: 'pages',
    fields: [
      {
        name: 'title',
        type: 'TEXT',
        params: ['NOT', 'NULL'],
        label: 'Title',
        required: true
      },
      {
        name: 'slug',
        type: 'TEXT',
        params: ['UNIQUE', 'NOT', 'NULL'],
        label: 'Slug (URL)',
        required: true,
        unique: true,
        pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$',
        reserved: true,
        slugFrom: 'title'
      },
      {
        name: 'content',
        type: 'TEXT',
        params: ['NOT', 'NULL'],
        label: 'Content',
        input: 'richtext',
        sanitize: 'html'
      },
      {
        name: 'published',
        type: 'TEXT',
        params: ['NOT', 'NULL'],
        label: 'Published',
        input: 'checkbox'
      }
    ]
  }
];
