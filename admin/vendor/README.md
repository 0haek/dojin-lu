# Vendored rich-text dependencies

These browser builds are served only by the local editor (`admin/`, never `public/`).

- **marked 16.4.2** — Markdown parser. MIT license; see `marked.LICENSE.md`.
  Source: <https://www.npmjs.com/package/marked/v/16.4.2> (file `lib/marked.umd.js`).
- **turndown 7.2.1** — HTML-to-Markdown serializer. MIT license; see `turndown.LICENSE`.
  Source: <https://www.npmjs.com/package/turndown/v/7.2.1> (file `lib/turndown.browser.umd.js`).

The editor uses them to convert the Admin Review/About Markdown to editable rich text
and back, and adds a custom spoiler rule. No network requests are made by the editor;
these files are loaded from the local server like `admin.css` and `admin.js`.
