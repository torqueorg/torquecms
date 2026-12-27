import { sanitizeHtml, sanitizeRow, stripHtml } from './sanitize.js';

describe('sanitizeHtml', () => {
  it.each([
    ['<script>alert(1)</script><p>ok</p>', ['<script', 'alert'], ['<p>ok</p>']],
    ['<p onclick="x()">ok</p>', ['onclick'], ['<p>ok</p>']],
    ['<img src="x" onerror="alert(1)">', ['onerror', '<img'], []],
    ['<a href="javascript:alert(1)">x</a>', ['javascript:'], []],
    ['<img src="data:image/svg+xml;base64,PHN2Zz4=">', ['data:', '<img'], []],
    [
      '<iframe src="https://example.com"></iframe><p>after</p>',
      ['<iframe'],
      ['<p>after</p>']
    ],
    ['<p style="color:red">styled</p>', ['style='], ['<p>styled</p>']],
    ['<img src="//evil.example/x.png">', ['evil.example', '<img'], []],
    ['<img src="/admin/secret.png">', ['/admin/secret', '<img'], []]
  ])('removes unsafe markup from %p', (input, removed, kept) => {
    const output = sanitizeHtml(input);

    for (const text of removed) {
      expect(output).not.toContain(text);
    }

    for (const text of kept) {
      expect(output).toContain(text);
    }
  });

  it('keeps safe formatting and headings', () => {
    const html =
      '<h2>Title</h2><p><strong>Bold</strong> <em>it</em> <u>u</u> <s>s</s></p>' +
      '<ul><li>one</li></ul><ol><li>two</li></ol><blockquote>q</blockquote>' +
      '<pre spellcheck="false" class="ql-syntax">code</pre><hr>';
    const output = sanitizeHtml(html);

    expect(output).toContain('<h2>Title</h2>');
    expect(output).toContain('<strong>Bold</strong>');
    expect(output).toContain('<em>it</em>');
    expect(output).toContain('<ul><li>one</li></ul>');
    expect(output).toContain('<ol><li>two</li></ol>');
    expect(output).toContain('<blockquote>q</blockquote>');
    expect(output).toContain('spellcheck="false"');
    expect(output).toContain('class="ql-syntax"');
    expect(output).toContain('<hr');
  });

  it('keeps https links and forces rel on target=_blank', () => {
    const output = sanitizeHtml(
      '<a href="https://example.com" target="_blank" rel="opener">x</a>'
    );

    expect(output).toContain('href="https://example.com"');
    expect(output).toContain('rel="noopener noreferrer"');
    expect(output).not.toContain('rel="opener"');
  });

  it('allows mailto links and drops other schemes', () => {
    expect(sanitizeHtml('<a href="mailto:a@b.co">m</a>')).toContain(
      'href="mailto:a@b.co"'
    );
    expect(sanitizeHtml('<a href="ftp://x.example/a">f</a>')).not.toContain(
      'ftp:'
    );
  });

  it('keeps relative uploads images and http(s) images', () => {
    const upload = sanitizeHtml(
      '<img src="/uploads/0191-abc.png" alt="a" width="10" height="20">'
    );
    const remote = sanitizeHtml('<img src="https://cdn.example/x.jpg">');

    expect(upload).toContain('src="/uploads/0191-abc.png"');
    expect(upload).toContain('alt="a"');
    expect(upload).toContain('width="10"');
    expect(remote).toContain('src="https://cdn.example/x.jpg"');
  });

  it('keeps ql-* classes and drops other classes', () => {
    const output = sanitizeHtml(
      '<p class="ql-align-center evil">a</p><span class="ql-ui">b</span><span class="bg-danger">c</span>'
    );

    expect(output).toContain('ql-align-center');
    expect(output).not.toContain('evil');
    expect(output).toContain('ql-ui');
    expect(output).not.toContain('bg-danger');
  });

  it('handles null and undefined as empty', () => {
    expect(sanitizeHtml(null)).toBe('');
    expect(sanitizeHtml(undefined)).toBe('');
  });
});

describe('stripHtml', () => {
  it('returns plain text with entities decoded and spaces collapsed', () => {
    expect(stripHtml('<p>Hello <b>you</b></p><p>1 &lt; 2 &amp; 3</p>')).toBe(
      'Hello you 1 < 2 & 3'
    );
  });
});

describe('sanitizeRow', () => {
  it('cleans only fields marked sanitize: html', () => {
    const row = sanitizeRow(
      { title: '<b>keep raw</b>', content: '<script>x</script><p>ok</p>' },
      [{ name: 'title' }, { name: 'content', sanitize: 'html' }]
    );

    expect(row.title).toBe('<b>keep raw</b>');
    expect(row.content).toBe('<p>ok</p>');
  });
});
