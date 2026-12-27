import sanitizeLib from 'sanitize-html';

// Allow-list HTML sanitizer for rich text (Quill output). Anything not listed
// is dropped: scripts, event handlers, style, iframes and javascript:/data: URLs.

const SAFE_IMAGE_SRC = /^(?:https?:\/\/|\/uploads\/)/i;

const OPTIONS = {
  allowedTags: [
    'p',
    'br',
    'h1',
    'h2',
    'h3',
    'h4',
    'strong',
    'b',
    'em',
    'i',
    'u',
    's',
    'a',
    'ul',
    'ol',
    'li',
    'blockquote',
    'pre',
    'code',
    'img',
    'span',
    'hr'
  ],
  allowedAttributes: {
    a: ['href', 'title', 'target', 'rel'],
    img: ['src', 'alt', 'width', 'height'],
    span: ['class'],
    p: ['class'],
    li: ['class'],
    pre: ['class', 'spellcheck']
  },
  allowedClasses: {
    p: ['ql-*'],
    span: ['ql-*'],
    li: ['ql-*'],
    pre: ['ql-*']
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesByTag: {
    img: ['http', 'https']
  },
  allowProtocolRelative: false,
  transformTags: {
    a: (tagName, attribs) => {
      const next = { ...attribs };

      if (next.target === '_blank') {
        next.rel = 'noopener noreferrer';
      }

      return { tagName, attribs: next };
    }
  },
  // Images may come from the site uploads folder or from an http(s) URL.
  exclusiveFilter: frame =>
    frame.tag === 'img' && !SAFE_IMAGE_SRC.test(frame.attribs.src || '')
};

export function sanitizeHtml(html) {
  return sanitizeLib(String(html ?? ''), OPTIONS);
}

// Plain text for lists and previews. Tags are removed and entities decoded.
export function stripHtml(html) {
  // Block boundaries become spaces, so "<p>a</p><p>b</p>" is not "ab".
  const spaced = String(html ?? '').replace(
    /<\/?(?:p|div|li|h[1-6]|blockquote|pre|ul|ol|br)\b[^>]*>/gi,
    ' '
  );

  return sanitizeLib(spaced, {
    allowedTags: [],
    allowedAttributes: {}
  })
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

// Returns a copy of row with every field marked sanitize: 'html' cleaned.
export function sanitizeRow(row, fields = []) {
  const copy = { ...row };

  for (const field of fields) {
    if (field.sanitize === 'html' && copy[field.name] != null) {
      copy[field.name] = sanitizeHtml(copy[field.name]);
    }
  }

  return copy;
}
