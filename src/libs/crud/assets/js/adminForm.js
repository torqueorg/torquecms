// Admin form helpers: Quill rich text editor and live slug from the title.
// Served from /js/adminForm.js. Loaded only when the form needs it.
(function () {
  'use strict';

  // Must match the server map in src/libs/slug.js.
  var CYRILLIC = {
    а: 'a',
    б: 'b',
    в: 'v',
    г: 'h',
    ґ: 'g',
    д: 'd',
    е: 'e',
    є: 'ie',
    ж: 'zh',
    з: 'z',
    и: 'y',
    і: 'i',
    ї: 'i',
    й: 'i',
    к: 'k',
    л: 'l',
    м: 'm',
    н: 'n',
    о: 'o',
    п: 'p',
    р: 'r',
    с: 's',
    т: 't',
    у: 'u',
    ф: 'f',
    х: 'kh',
    ц: 'ts',
    ч: 'ch',
    ш: 'sh',
    щ: 'shch',
    ь: '',
    ъ: '',
    ы: 'y',
    э: 'e',
    ю: 'iu',
    я: 'ia',
    ё: 'e'
  };

  var TOOLBAR = [
    [{ header: [2, 3, false] }],
    ['bold', 'italic', 'underline', 'strike'],
    ['link'],
    [{ list: 'ordered' }, { list: 'bullet' }],
    ['blockquote', 'code-block'],
    ['image'],
    ['clean']
  ];

  function slugify(text) {
    var s = String(text || '')
      .toLowerCase()
      .replace(/['’ʼ]/g, '')
      .replace(/[Ѐ-ӿ]/g, function (ch) {
        return Object.prototype.hasOwnProperty.call(CYRILLIC, ch)
          ? CYRILLIC[ch]
          : '';
      })
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80)
      .replace(/-+$/, '');

    return s || 'page';
  }

  function uploadImage(file) {
    var body = new FormData();

    body.append('file', file);

    return fetch('/admin/uploads', {
      method: 'POST',
      body: body,
      credentials: 'same-origin'
    }).then(function (response) {
      return response
        .json()
        .catch(function () {
          return {};
        })
        .then(function (json) {
          if (!response.ok || !json.url) {
            throw new Error(json.error || 'Upload failed');
          }

          return json.url;
        });
    });
  }

  // Opens a file picker, uploads the chosen image and inserts it at the
  // cursor position that was active when the button was pressed.
  function pickImage(quill) {
    var range = quill.getSelection(true);
    var index = range ? range.index : quill.getLength();
    var picker = document.createElement('input');

    picker.type = 'file';
    picker.accept = 'image/png,image/jpeg,image/gif,image/webp';
    picker.onchange = function () {
      var file = picker.files && picker.files[0];

      if (!file) {
        return;
      }

      uploadImage(file)
        .then(function (url) {
          quill.insertEmbed(index, 'image', url, 'user');
          quill.setSelection(index + 1, 0, 'user');
        })
        .catch(function (err) {
          window.alert(err.message || 'Upload failed');
        });
    };
    picker.click();
  }

  function initRichText(form) {
    var Quill = window.Quill;

    if (!Quill) {
      return;
    }

    var fields = form.querySelectorAll('[data-richtext-field]');

    Array.prototype.forEach.call(fields, function (container) {
      var name = container.getAttribute('data-richtext-field');
      var input = form.elements[name];

      if (!input) {
        return;
      }

      var quill = new Quill(container, {
        theme: 'snow',
        modules: {
          toolbar: {
            container: TOOLBAR,
            handlers: {
              image: function () {
                pickImage(quill);
              }
            }
          }
        }
      });

      // The hidden input is the value that gets submitted.
      var sync = function () {
        var empty = quill.getLength() <= 1 && !quill.root.querySelector('img');

        input.value = empty ? '' : quill.root.innerHTML;
      };

      // The server value is read from the escaped hidden input, never from the page.
      if (input.value) {
        quill.clipboard.dangerouslyPasteHTML(input.value, 'silent');
      }

      sync();
      quill.on('text-change', sync);
      form.addEventListener('submit', sync);
    });
  }

  function initSlug(form) {
    var slugInput = form.querySelector('[data-slug-live]');

    if (!slugInput) {
      return;
    }

    var source = form.elements[slugInput.getAttribute('data-slug-from')];

    if (!source) {
      return;
    }

    // Once the user edits the slug by hand, stop overwriting it.
    var touched = slugInput.value.trim() !== '';

    slugInput.addEventListener('input', function () {
      touched = true;
    });

    source.addEventListener('input', function () {
      if (touched) {
        return;
      }

      slugInput.value = source.value.trim() === '' ? '' : slugify(source.value);
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    var form = document.getElementById('crud-form');

    if (!form) {
      return;
    }

    initRichText(form);
    initSlug(form);
  });
})();
