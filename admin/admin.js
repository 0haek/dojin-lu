(function () {
  'use strict';

  var $ = function (selector, root) { return (root || document).querySelector(selector); };
  var $$ = function (selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); };

  var form = $('#editor-form');
  var recordList = $('#record-list');
  var recordSearch = $('#record-search');
  var collectionView = $('#collection-view');
  var collectionRows = $('#collection-rows');
  var collectionSummary = $('#table-summary');
  var tableSearch = $('#table-search');
  var tableNewRecord = $('#table-new-record');
  var editorNav = $('#editor-nav');
  var backToRecords = $('#back-to-records');
  var brandHome = $('.topbar__brand');
  var batchAddImages = $('#batch-add-images');
  var batchImageInput = $('#batch-image-input');
  var collectionMessage = $('#collection-message');
  var fieldPublicUrl = $('#field-public-url');
  var publicUrlPreview = $('#public-url-preview');
  var tagPicker = $('#tag-picker');
  var selectedTagsEl = $('#selected-tags');
  var tagSearch = $('#tag-search');
  var tagAddInput = $('#tag-add-input');
  var tagAddGroup = $('#tag-add-group');
  var tagAddButton = $('#tag-add-button');
  var tagAddSuggestions = $('#tag-add-suggestions');
  var fileInput = $('#image-input');
  var imageDrop = $('#image-drop');
  var toastEl = $('#toast');
  var noticeEl = $('#form-message');
  var tagDialog = $('#tag-dialog');
  var tagForm = $('#tag-form');
  var tagMessage = $('#tag-message');
  var tagGroup = $('#tag-group');
  var tagSlug = $('#tag-slug');
  var tagLabel = $('#tag-label');
  var tagDescription = $('#tag-description');
  var publishButton = $('#publish-site');
  var publishDialog = $('#publish-dialog');
  var publishTitle = $('#publish-dialog-title');
  var publishLede = $('#publish-lede');
  var publishStatus = $('#publish-status');
  var publishLogDetails = $('#publish-log-details');
  var publishLog = $('#publish-log');
  var publishClose = $('#publish-close');
  var publishDone = $('#publish-done');
  var publishViewSite = $('#publish-view-site');
  var aboutView = $('#about-view');
  var aboutForm = $('#about-form');
  var aboutBack = $('#about-back');
  var aboutTitle = $('#about-title');
  var aboutDescription = $('#about-description');
  var aboutBody = $('#about-body');
  var aboutSaveStatus = $('#about-save-status');
  var aboutMessage = $('#about-message');
  var richEditors = [];
  var toastTimer = null;
  var quickAddBusy = false;
  var publishing = false;
  var PUBLISH_URL = 'https://catalog.dojinlu.workers.dev/';
  var TAG_GROUP_STORE = 'dojin-lu-admin:tag-group';

  var state = {
    records: [],
    groups: [],
    authors: [],
    defaults: {},
    view: 'index',
    mode: 'new',
    slug: null,
    original: null,
    dirty: false,
    saving: false,
    batching: false,
    selectedTags: new Set(),
    imageData: null,
    imageName: '',
    removeImage: false,
    previewUrl: '',
    slugTouched: false,
    search: '',
    about: null,
    aboutDirty: false,
    aboutSaving: false
  };

  // -------------------------------------------------------------------------
  // API
  // -------------------------------------------------------------------------

  function api(path, options) {
    options = options || {};
    var headers = { Accept: 'application/json' };
    var fetchOptions = { method: options.method || 'GET', headers: headers };
    if (fetchOptions.method !== 'GET') headers['X-Dojin-Admin'] = '1';
    if (options.json !== undefined) {
      headers['Content-Type'] = 'application/json';
      fetchOptions.body = JSON.stringify(options.json);
    }
    if (options.raw !== undefined) headers['Content-Type'] = options.raw.type || 'application/octet-stream';
    return fetch(path, fetchOptions).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (data) {
        if (!response.ok) {
          var error = new Error(data.error || ('Request failed with ' + response.status));
          error.status = response.status;
          error.data = data;
          throw error;
        }
        return data;
      });
    });
  }

  function formatError(error) {
    var text = error && error.message ? error.message : 'Something went wrong.';
    if (error && error.data && error.data.output) text += '\n\n' + error.data.output;
    return text;
  }

  // -------------------------------------------------------------------------
  // Rich-text editor (Markdown backed)
  // -------------------------------------------------------------------------

  function escapeHtml(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function markdownToEditorHtml(markdown) {
    var source = String(markdown || '');
    var prepared = source.replace(/\{\{<\s*spoiler\s*>\}\}([\s\S]*?)\{\{<\s*\/spoiler\s*>\}\}/g, function (_, text) {
      return '<span class="rte-spoiler">' + escapeHtml(text.trim()) + '</span>';
    });
    if (window.marked && typeof window.marked.parse === 'function') {
      try {
        return window.marked.parse(prepared, { gfm: true, breaks: false });
      } catch (error) {
        return '<p>' + escapeHtml(source).replace(/\n\n+/g, '</p><p>') + '</p>';
      }
    }
    return '<p>' + escapeHtml(source).replace(/\n\n+/g, '</p><p>').replace(/\n/g, '<br>') + '</p>';
  }

  var turndownService = null;

  function getTurndown() {
    if (turndownService) return turndownService;
    if (!window.TurndownService) return null;
    var td = new window.TurndownService({
      headingStyle: 'atx',
      bulletListMarker: '-',
      codeBlockStyle: 'fenced',
      emDelimiter: '*',
      strongDelimiter: '**',
      linkStyle: 'inlined',
      br: '  '
    });
    td.addRule('rteStrike', {
      filter: ['del', 's', 'strike'],
      replacement: function (content) { return '~~' + content + '~~'; }
    });
    td.addRule('rteSpoiler', {
      filter: function (node) {
        return node.nodeName === 'SPAN' && node.classList && node.classList.contains('rte-spoiler');
      },
      replacement: function (content, node) {
        return '{{< spoiler >}}' + String(node.textContent || '').replace(/\s+/g, ' ').trim() + '{{< /spoiler >}}';
      }
    });
    turndownService = td;
    return td;
  }

  function editorHtmlToMarkdown(html) {
    var td = getTurndown();
    if (!td) return '';
    var container = document.createElement('div');
    container.innerHTML = html || '';
    return td.turndown(container)
      .replace(/\u00a0/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function rteParts(root) {
    if (!root) return null;
    var surface = root.querySelector('[data-rte-surface]');
    var source = root.querySelector('textarea');
    if (!surface || !source) return null;
    return { root: root, surface: surface, source: source };
  }

  function syncRichEditor(root) {
    var parts = rteParts(root);
    if (!parts || root.classList.contains('is-source')) return;
    parts.source.value = editorHtmlToMarkdown(parts.surface.innerHTML);
  }

  function syncAllRichEditors() {
    richEditors.forEach(function (root) { syncRichEditor(root); });
  }

  function renderRichEditor(sourceOrId) {
    if (!window.marked || !window.TurndownService) return;
    var source = typeof sourceOrId === 'string' ? document.getElementById(sourceOrId) : sourceOrId;
    if (!source || !source.closest) return;
    var root = source.closest('[data-rte]');
    var parts = rteParts(root);
    if (!parts) return;
    root.classList.remove('is-source');
    parts.surface.hidden = false;
    parts.source.hidden = true;
    parts.surface.innerHTML = markdownToEditorHtml(parts.source.value);
    var toolbar = root.querySelector('.rte__toolbar');
    if (toolbar) toolbar.hidden = false;
    var button = root.querySelector('[data-rte-action="source"]');
    if (button) {
      button.textContent = 'Markdown';
      button.setAttribute('aria-pressed', 'false');
    }
  }

  function setRichSourceMode(root) {
    var parts = rteParts(root);
    if (!parts) return;
    if (root.classList.contains('is-source')) {
      renderRichEditor(parts.source);
      parts.surface.focus();
      return;
    }
    syncRichEditor(root);
    root.classList.add('is-source');
    parts.surface.hidden = true;
    parts.source.hidden = false;
    var toolbar = root.querySelector('.rte__toolbar');
    if (toolbar) toolbar.hidden = true;
    var button = root.querySelector('[data-rte-action="source"]');
    if (button) {
      button.textContent = 'Rich text';
      button.setAttribute('aria-pressed', 'true');
    }
    parts.source.focus();
  }

  function selectionInRte(surface) {
    var selection = window.getSelection();
    if (!selection || !selection.rangeCount) return null;
    var range = selection.getRangeAt(0);
    if (!surface.contains(range.commonAncestorContainer)) return null;
    return { selection: selection, range: range };
  }

  function closestRteBlock(node, surface) {
    var el = node && node.nodeType === 1 ? node : node && node.parentElement;
    while (el && el !== surface) {
      if (/^(P|H1|H2|H3|H4|LI|BLOCKQUOTE|PRE|DIV)$/.test(el.tagName)) return el;
      el = el.parentElement;
    }
    return surface;
  }

  function wrapRteSelection(surface, tagName, className, placeholder) {
    var picked = selectionInRte(surface);
    if (!picked) return;
    var range = picked.range;
    var wrapper = document.createElement(tagName);
    if (className) wrapper.className = className;
    if (range.collapsed) {
      wrapper.textContent = placeholder || '';
      range.insertNode(wrapper);
      var after = document.createTextNode('\u00a0');
      wrapper.parentNode.insertBefore(after, wrapper.nextSibling);
      var newRange = document.createRange();
      newRange.selectNodeContents(wrapper);
      picked.selection.removeAllRanges();
      picked.selection.addRange(newRange);
      return;
    }
    var startBlock = closestRteBlock(range.startContainer, surface);
    var endBlock = closestRteBlock(range.endContainer, surface);
    if (startBlock !== endBlock) {
      toast('Select text within one paragraph to apply this format.');
      return;
    }
    try {
      var fragment = range.extractContents();
      wrapper.appendChild(fragment);
      range.insertNode(wrapper);
      var wrappedRange = document.createRange();
      wrappedRange.selectNodeContents(wrapper);
      picked.selection.removeAllRanges();
      picked.selection.addRange(wrappedRange);
    } catch (error) {
      toast('Could not apply that formatting to the selection.');
    }
  }

  function insertRteLink(surface) {
    var picked = selectionInRte(surface);
    if (!picked) return;
    var savedRange = picked.range.cloneRange();
    var url = window.prompt('Link URL (https://…, mailto:, or a site path starting with /):', 'https://');
    if (url === null) return;
    url = url.trim();
    if (!url) return;
    if (!/^(https?:\/\/|mailto:|\/|#)/i.test(url)) {
      toast('Use a full URL, mailto:, or a site path starting with / or #.');
      return;
    }
    surface.focus();
    var selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(savedRange);
    if (!savedRange.collapsed) {
      document.execCommand('createLink', false, url);
      return;
    }
    var link = document.createElement('a');
    link.href = url;
    link.textContent = url;
    savedRange.insertNode(link);
    var after = document.createTextNode('\u00a0');
    link.parentNode.insertBefore(after, link.nextSibling);
    var newRange = document.createRange();
    newRange.selectNodeContents(link);
    selection.removeAllRanges();
    selection.addRange(newRange);
  }

  function applyRteCommand(root, command) {
    var parts = rteParts(root);
    if (!parts) return;
    var surface = parts.surface;
    surface.focus();
    try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (error) {}
    switch (command) {
      case 'bold':
        document.execCommand('bold');
        break;
      case 'italic':
        document.execCommand('italic');
        break;
      case 'strike':
        document.execCommand('strikeThrough');
        break;
      case 'paragraph':
        document.execCommand('formatBlock', false, 'p');
        break;
      case 'h2':
        document.execCommand('formatBlock', false, 'h2');
        break;
      case 'h3':
        document.execCommand('formatBlock', false, 'h3');
        break;
      case 'blockquote':
        document.execCommand('formatBlock', false, 'blockquote');
        break;
      case 'ul':
        document.execCommand('insertUnorderedList');
        break;
      case 'ol':
        document.execCommand('insertOrderedList');
        break;
      case 'code':
        wrapRteSelection(surface, 'code', '', 'code');
        break;
      case 'link':
        insertRteLink(surface);
        break;
      case 'spoiler':
        wrapRteSelection(surface, 'span', 'rte-spoiler', 'Spoiler text');
        break;
      default:
        break;
    }
    syncRichEditor(root);
    surface.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function initRichEditors() {
    $$('[data-rte]').forEach(function (root) {
      var parts = rteParts(root);
      if (!parts) return;
      if (!window.marked || !window.TurndownService) {
        parts.surface.hidden = true;
        parts.source.hidden = false;
        var toolbar = root.querySelector('.rte__toolbar');
        if (toolbar) toolbar.hidden = true;
        var sourceButton = root.querySelector('[data-rte-action="source"]');
        if (sourceButton) sourceButton.hidden = true;
        return;
      }
      if (root.dataset.rteReady === '1') return;
      root.dataset.rteReady = '1';
      richEditors.push(root);
      renderRichEditor(parts.source);

      parts.surface.addEventListener('input', function () { syncRichEditor(root); });
      parts.surface.addEventListener('focus', function () {
        try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (error) {}
      });
      parts.surface.addEventListener('paste', function (event) {
        if (!event.clipboardData) return;
        var text = event.clipboardData.getData('text/plain');
        if (!text) return;
        event.preventDefault();
        document.execCommand('insertText', false, text);
        syncRichEditor(root);
      });

      var toolbar = root.querySelector('.rte__toolbar');
      if (toolbar) {
        toolbar.addEventListener('mousedown', function (event) {
          if (event.target.closest && event.target.closest('button')) event.preventDefault();
        });
      }
      root.addEventListener('click', function (event) {
        var commandButton = event.target.closest ? event.target.closest('[data-rte-command]') : null;
        if (commandButton && root.contains(commandButton)) {
          event.preventDefault();
          applyRteCommand(root, commandButton.dataset.rteCommand);
          return;
        }
        var sourceButton = event.target.closest ? event.target.closest('[data-rte-action="source"]') : null;
        if (sourceButton && root.contains(sourceButton)) {
          event.preventDefault();
          setRichSourceMode(root);
        }
      });
    });
  }

  // -------------------------------------------------------------------------
  // Small UI helpers
  // -------------------------------------------------------------------------

  function toast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toastEl.hidden = true; }, 3800);
  }

  function showNotice(message, kind) {
    if (!noticeEl) return;
    noticeEl.textContent = message;
    noticeEl.className = 'notice' + (kind ? ' notice--' + kind : '');
    noticeEl.hidden = false;
  }

  function clearNotice() {
    if (!noticeEl) return;
    noticeEl.hidden = true;
    noticeEl.textContent = '';
  }

  function showCollectionNotice(message, kind) {
    if (!collectionMessage) return;
    collectionMessage.textContent = message;
    collectionMessage.className = 'notice' + (kind ? ' notice--' + kind : '');
    collectionMessage.hidden = false;
  }

  function clearCollectionNotice() {
    if (!collectionMessage) return;
    collectionMessage.hidden = true;
    collectionMessage.textContent = '';
  }

  function setDirty(dirty) {
    state.dirty = Boolean(dirty);
    updateSaveStatus();
  }

  function updateSaveStatus() {
    var el = $('#save-status');
    if (!el) return;
    if (state.saving) {
      el.textContent = 'Saving…';
      el.dataset.state = 'saving';
    } else if (state.dirty) {
      el.textContent = 'Unsaved changes';
      el.dataset.state = 'dirty';
    } else {
      el.textContent = state.mode === 'new' ? 'Not saved yet' : 'All changes saved';
      el.dataset.state = 'clean';
    }
  }

  function setBusy(busy) {
    state.saving = busy;
    $$('#editor-form button[type="submit"]').forEach(function (button) { button.disabled = busy; });
    var deleteBtn = $('#delete-record');
    if (deleteBtn) deleteBtn.disabled = busy;
    updateSaveStatus();
  }

  function slugify(value) {
    return String(value || '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  function updatePublicUrl() {
    if (!fieldPublicUrl) return;
    var publicSlug = slugify(field('field-title').value.trim());
    var path = publicSlug ? '/comics/' + publicSlug + '/' : '';
    fieldPublicUrl.value = path;
    if (publicUrlPreview) {
      if (publicSlug) {
        publicUrlPreview.hidden = false;
        publicUrlPreview.href = 'http://localhost:1313' + path;
      } else {
        publicUrlPreview.hidden = true;
        publicUrlPreview.removeAttribute('href');
      }
    }
  }

  function field(id) { return $('#' + id); }

  // -------------------------------------------------------------------------
  // State and record list
  // -------------------------------------------------------------------------

  function filterRecords() {
    var query = state.search.trim().toLowerCase();
    var tokens = query ? query.split(/\s+/) : [];
    var records = state.records.filter(function (record) {
      if (!tokens.length) return true;
      var haystack = [record.title, (record.authors || []).join(' '), record.shelf_location, record.slug].join(' ').toLowerCase();
      return tokens.every(function (token) { return haystack.indexOf(token) !== -1; });
    });
    return { query: query, records: records };
  }

  function setSearch(value) {
    state.search = value;
    if (recordSearch && recordSearch.value !== value) recordSearch.value = value;
    if (tableSearch && tableSearch.value !== value) tableSearch.value = value;
    renderRecordList();
    renderCollectionTable();
  }

  function applyState(data) {
    state.records = data.records || [];
    state.about = data.about || state.about;
    state.groups = data.groups || [];
    state.authors = data.authors || [];
    state.defaults = data.defaults || {};
    renderRecordList();
    renderCollectionTable();
  }

  function renderRecordList() {
    if (!recordList) return;
    var filtered = filterRecords();
    var query = filtered.query;
    var records = filtered.records;

    recordList.replaceChildren();
    records.forEach(function (record) {
      var item = document.createElement('li');
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'record-item';
      button.dataset.slug = record.slug;
      button.setAttribute('aria-current', state.mode === 'edit' && record.slug === state.slug ? 'true' : 'false');

      if (record.cover_url) {
        var thumb = document.createElement('img');
        thumb.className = 'record-thumb';
        thumb.src = record.cover_url;
        thumb.alt = '';
        thumb.loading = 'lazy';
        button.appendChild(thumb);
      } else {
        var blank = document.createElement('span');
        blank.className = 'record-thumb record-thumb--empty';
        blank.setAttribute('aria-hidden', 'true');
        blank.textContent = 'No image';
        button.appendChild(blank);
      }

      var copy = document.createElement('span');
      var title = document.createElement('span');
      title.className = 'record-item__title';
      title.textContent = record.title || 'Untitled';
      copy.appendChild(title);
      var meta = document.createElement('span');
      meta.className = 'record-item__meta';
      meta.textContent = (record.authors || []).join(', ');
      if (record.sample) {
        var flag = document.createElement('span');
        flag.className = 'record-item__flags';
        flag.textContent = 'DEMO';
        meta.appendChild(flag);
      }
      copy.appendChild(meta);
      button.appendChild(copy);
      item.appendChild(button);
      recordList.appendChild(item);
    });

    var total = state.records.length;
    var count = $('#record-count');
    if (count) {
      if (!total) count.textContent = 'No records yet';
      else if (query) count.textContent = records.length + ' of ' + total + ' records';
      else count.textContent = total + ' record' + (total === 1 ? '' : 's');
    }
    var empty = $('#record-list-empty');
    if (empty) empty.hidden = !(query && total && records.length === 0);
  }

  function jumpToTop() {
    var root = document.documentElement;
    var previous = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto';
    window.scrollTo(0, 0);
    root.style.scrollBehavior = previous;
  }

  function renderCollectionTable() {
    if (!collectionRows) return;
    var filtered = filterRecords();
    var query = filtered.query;
    var records = filtered.records;
    collectionRows.replaceChildren();

    if (!records.length) {
      var emptyRow = document.createElement('tr');
      var emptyCell = document.createElement('td');
      emptyCell.colSpan = 7;
      emptyCell.className = 'table-empty';
      emptyCell.textContent = state.records.length
        ? 'No records match that search.'
        : 'No records yet. Use “+ New record” to add the first one.';
      emptyRow.appendChild(emptyCell);
      collectionRows.appendChild(emptyRow);
    }

    records.forEach(function (record) {
      var row = document.createElement('tr');
      row.className = 'records-row';
      row.dataset.slug = record.slug;

      var previewCell = document.createElement('td');
      previewCell.className = 'cell-preview';
      if (record.cover_url) {
        var image = document.createElement('img');
        image.className = 'table-thumb';
        image.src = record.cover_url;
        image.alt = '';
        image.loading = 'lazy';
        previewCell.appendChild(image);
      } else {
        var blank = document.createElement('span');
        blank.className = 'table-thumb table-thumb--empty';
        blank.textContent = 'No image';
        previewCell.appendChild(blank);
      }
      row.appendChild(previewCell);

      var idCell = document.createElement('td');
      idCell.className = 'cell-id';
      idCell.textContent = record.shelf_location || '—';
      row.appendChild(idCell);

      var titleCell = document.createElement('td');
      titleCell.className = 'cell-title';
      var titleButton = document.createElement('button');
      titleButton.type = 'button';
      titleButton.className = 'records-title';
      titleButton.dataset.openSlug = record.slug;
      titleButton.setAttribute('aria-label', 'Edit ' + (record.title || 'untitled record'));
      titleButton.textContent = record.title || 'Untitled';
      titleCell.appendChild(titleButton);
      var sub = document.createElement('div');
      sub.className = 'cell-title__sub';
      if (record.series) {
        var series = document.createElement('span');
        series.textContent = record.series + (record.series_index !== null && record.series_index !== undefined ? ' #' + record.series_index : '');
        sub.appendChild(series);
      }
      if (record.hidden) {
        var hiddenFlag = document.createElement('span');
        hiddenFlag.className = 'title-flag title-flag--hidden';
        hiddenFlag.textContent = 'Hidden';
        hiddenFlag.title = 'Hidden from the main catalog';
        sub.appendChild(hiddenFlag);
      }
      if (record.sample) {
        var demoFlag = document.createElement('span');
        demoFlag.className = 'title-flag title-flag--demo';
        demoFlag.textContent = 'Demo';
        sub.appendChild(demoFlag);
      }
      if (sub.childNodes.length) titleCell.appendChild(sub);
      row.appendChild(titleCell);

      var authorsCell = document.createElement('td');
      authorsCell.className = 'cell-authors';
      if (record.authors && record.authors.length) {
        authorsCell.textContent = record.authors.join(', ');
      } else {
        var uncredited = document.createElement('span');
        uncredited.className = 'cell-authors__empty';
        uncredited.textContent = 'Uncredited';
        authorsCell.appendChild(uncredited);
      }
      row.appendChild(authorsCell);

      var tagsCell = document.createElement('td');
      tagsCell.className = 'cell-tags';
      var tagsWrap = document.createElement('div');
      tagsWrap.className = 'table-tags';
      var tags = record.tags || [];
      tags.slice(0, 3).forEach(function (tagKey) {
        var meta = tagMeta(tagKey);
        var chip = document.createElement('span');
        chip.className = 'table-tag';
        chip.title = tagKey + (meta && meta.description ? ' — ' + meta.description : '');
        chip.textContent = (meta && meta.label) || tagKey;
        tagsWrap.appendChild(chip);
      });
      if (tags.length > 3) {
        var more = document.createElement('span');
        more.className = 'table-tag-more';
        more.textContent = '+' + (tags.length - 3);
        more.title = tags.slice(3).join(', ');
        tagsWrap.appendChild(more);
      }
      if (!tags.length) {
        var noTags = document.createElement('span');
        noTags.className = 'table-tag-more';
        noTags.textContent = 'No tags';
        tagsWrap.appendChild(noTags);
      }
      tagsCell.appendChild(tagsWrap);
      row.appendChild(tagsCell);

      var filedCell = document.createElement('td');
      filedCell.className = 'cell-filed';
      filedCell.textContent = record.date || '—';
      row.appendChild(filedCell);

      var actionCell = document.createElement('td');
      actionCell.className = 'cell-action';
      var editButton = document.createElement('button');
      editButton.type = 'button';
      editButton.className = 'btn btn--small';
      editButton.dataset.openSlug = record.slug;
      editButton.setAttribute('aria-label', 'Edit ' + (record.title || 'untitled record'));
      editButton.textContent = 'Edit';
      actionCell.appendChild(editButton);
      row.appendChild(actionCell);

      collectionRows.appendChild(row);
    });

    var total = state.records.length;
    var tagTotal = state.groups.reduce(function (sum, group) { return sum + (group.tags || []).length; }, 0);
    if (collectionSummary) {
      if (!total) collectionSummary.textContent = 'No records yet';
      else if (query) collectionSummary.textContent = records.length + ' of ' + total + ' records';
      else collectionSummary.textContent = total + ' record' + (total === 1 ? '' : 's') + ' · ' + tagTotal + ' tags · shelf order';
    }
  }

  function showEditorView() {
    state.view = 'editor';
    document.body.classList.remove('view-index');
    document.body.classList.add('view-editor');
    if (collectionView) collectionView.hidden = true;
    if (form) form.hidden = false;
    if (editorNav) editorNav.hidden = false;
    if (aboutView) aboutView.hidden = true;
    jumpToTop();
  }

  function hasUnsavedChanges() {
    return (state.view === 'editor' && state.dirty) || (state.view === 'about' && state.aboutDirty);
  }

  function showIndexView(force) {
    if (!force && hasUnsavedChanges() && !window.confirm('You have unsaved changes. Discard them and return to all records?')) return false;
    state.view = 'index';
    state.mode = 'index';
    state.slug = null;
    state.original = null;
    state.dirty = false;
    state.aboutDirty = false;
    clearNotice();
    document.body.classList.remove('view-editor');
    document.body.classList.add('view-index');
    if (collectionView) collectionView.hidden = false;
    if (form) form.hidden = true;
    if (editorNav) editorNav.hidden = true;
    if (aboutView) aboutView.hidden = true;
    renderRecordList();
    renderCollectionTable();
    try { history.replaceState(null, '', window.location.pathname + window.location.search); } catch (error) {}
    jumpToTop();
    return true;
  }

  function handleHashChange() {
    var wanted = null;
    try { wanted = decodeURIComponent(window.location.hash.replace(/^#/, '')); } catch (error) {}
    if (wanted === 'about') {
      if (state.view !== 'about') openAboutView(state.view === 'index');
      return;
    }
    if (wanted) {
      var record = state.records.find(function (item) { return item.slug === wanted; });
      if (record && (state.view !== 'editor' || state.slug !== record.slug)) {
        selectRecord(record.slug, state.view === 'index');
      }
      return;
    }
    if (state.view === 'editor' || state.view === 'about') showIndexView();
  }

  // -------------------------------------------------------------------------
  // About page
  // -------------------------------------------------------------------------

  function updateAboutStatus() {
    if (!aboutSaveStatus) return;
    if (state.aboutSaving) {
      aboutSaveStatus.textContent = 'Saving…';
      aboutSaveStatus.dataset.state = 'saving';
    } else if (state.aboutDirty) {
      aboutSaveStatus.textContent = 'Unsaved changes';
      aboutSaveStatus.dataset.state = 'dirty';
    } else {
      aboutSaveStatus.textContent = 'All changes saved';
      aboutSaveStatus.dataset.state = 'clean';
    }
  }

  function setAboutDirty(dirty) {
    state.aboutDirty = Boolean(dirty);
    updateAboutStatus();
  }

  function setAboutSaving(busy) {
    state.aboutSaving = Boolean(busy);
    $$('#about-form button[type="submit"]').forEach(function (button) { button.disabled = Boolean(busy); });
    updateAboutStatus();
  }

  function showAboutMessage(message, kind) {
    if (!aboutMessage) return;
    aboutMessage.textContent = message;
    aboutMessage.className = 'notice' + (kind ? ' notice--' + kind : '');
    aboutMessage.hidden = false;
  }

  function clearAboutMessage() {
    if (!aboutMessage) return;
    aboutMessage.hidden = true;
    aboutMessage.textContent = '';
  }

  function populateAboutForm() {
    var about = state.about || {};
    aboutTitle.value = about.title || '';
    aboutDescription.value = about.description || '';
    aboutBody.value = about.body || '';
    renderRichEditor(aboutBody);
    clearAboutMessage();
    updateAboutStatus();
  }

  function showAboutView() {
    state.view = 'about';
    state.mode = 'about';
    state.slug = null;
    state.original = null;
    state.dirty = false;
    clearNotice();
    clearCollectionNotice();
    if (collectionView) collectionView.hidden = true;
    if (form) form.hidden = true;
    if (editorNav) editorNav.hidden = true;
    if (aboutView) aboutView.hidden = false;
    document.body.classList.remove('view-index');
    document.body.classList.add('view-editor');
    renderRecordList();
    jumpToTop();
  }

  function openAboutView(force) {
    if (state.batching) return false;
    if (state.view === 'about') return true;
    if (!force && hasUnsavedChanges() && !window.confirm('You have unsaved changes. Discard them and edit the About page?')) return false;
    if (!state.about) {
      toast('The About page data is not loaded yet.');
      return false;
    }
    state.aboutDirty = false;
    state.aboutSaving = false;
    showAboutView();
    populateAboutForm();
    try { history.replaceState(null, '', '#about'); } catch (error) {}
    return true;
  }

  function collectAbout() {
    syncAllRichEditors();
    return {
      title: aboutTitle.value.trim(),
      description: aboutDescription.value.trim(),
      body: aboutBody.value.replace(/\r\n/g, '\n')
    };
  }

  function handleAboutSave(event) {
    if (event) event.preventDefault();
    if (state.aboutSaving) return Promise.resolve(false);
    clearAboutMessage();
    var payload = collectAbout();
    if (!payload.title) {
      showAboutMessage('Title is required.');
      return Promise.resolve(false);
    }
    setAboutSaving(true);
    return api('/api/about', { method: 'PUT', json: payload })
      .then(function (result) {
        state.about = result.about || payload;
        state.aboutDirty = false;
        populateAboutForm();
        updateAboutStatus();
        toast('About page saved.');
        if (result.output && result.output.indexOf('WARN') !== -1) showAboutMessage(result.output, 'ok');
        return true;
      })
      .catch(function (error) {
        showAboutMessage(formatError(error));
        return false;
      })
      .finally(function () { setAboutSaving(false); });
  }

  // -------------------------------------------------------------------------
  // Form population
  // -------------------------------------------------------------------------

  function updateHeader() {
    var isNew = state.mode === 'new';
    var record = state.original;
    $('#editor-kicker').textContent = isNew ? 'New record' : 'Editing record';
    var title = $('#editor-title');
    if (isNew) {
      title.textContent = $('#field-title').value.trim() || 'New record';
      $('#editor-meta').textContent = 'Fill in the details, then choose an image.';
    } else {
      title.textContent = (record && record.title) || 'Untitled';
      var bits = [];
      if (record && record.shelf_location) bits.push('Shelf ' + record.shelf_location);
      if (state.slug) bits.push('File slug: ' + state.slug);
      $('#editor-meta').textContent = bits.join(' · ');
    }
    var deleteBtn = $('#delete-record');
    if (deleteBtn) deleteBtn.hidden = isNew;
    $$('#editor-form button[type="submit"]').forEach(function (button) {
      button.textContent = isNew ? 'Create record' : 'Save changes';
    });
    updateSaveStatus();
  }

  function updateImageUi() {
    var img = $('#image-preview');
    var empty = $('#image-empty');
    var hasImage = Boolean(state.previewUrl) && !state.removeImage;
    if (hasImage) {
      img.src = state.previewUrl;
      img.hidden = false;
      empty.hidden = true;
    } else {
      img.removeAttribute('src');
      img.hidden = true;
      empty.hidden = false;
    }
    var remove = $('#image-remove');
    if (remove) remove.hidden = !hasImage;
    var filename = $('#image-filename');
    if (filename) {
      if (state.imageData) filename.textContent = state.imageName || 'new image';
      else if (state.mode === 'edit' && state.original && state.original.cover && !state.removeImage) filename.textContent = state.original.cover;
      else filename.textContent = '';
    }
    var choose = $('#image-choose');
    if (choose) choose.textContent = hasImage ? 'Replace image…' : 'Choose image…';
  }

  function setFieldsFromRecord(record) {
    field('field-title').value = record.title || '';
    field('field-slug').value = record.slug || '';
    field('field-authors').value = (record.authors || []).join('\n');
    field('field-shelf-location').value = record.shelf_location || '';
    field('field-date').value = record.date || '';
    field('field-series').value = record.series || '';
    field('field-series-index').value = record.series_index === null || record.series_index === undefined ? '' : record.series_index;
    field('field-pages').value = record.pages === null || record.pages === undefined ? '' : record.pages;
    field('field-language').value = record.language || '';
    field('field-acquired-from').value = record.acquired_from || '';
    field('field-hidden').checked = Boolean(record.hidden);
    field('field-sample').checked = Boolean(record.sample);
    field('field-body').value = record.body || '';
    renderRichEditor('field-body');
  }

  function prepareNewRecord() {
    var defaults = state.defaults || {};
    setFieldsFromRecord({
      title: '',
      slug: '',
      authors: [],
      shelf_location: defaults.shelf_location || '',
      date: defaults.date || '',
      series: '',
      series_index: null,
      pages: null,
      language: '',
      acquired_from: '',
      hidden: Boolean(defaults.hidden),
      sample: Boolean(defaults.sample),
      body: ''
    });
    state.selectedTags = new Set(defaults.tags || []);
    state.imageData = null;
    state.imageName = '';
    state.removeImage = false;
    state.previewUrl = '';
    state.slugTouched = false;
    field('field-slug').readOnly = false;
    $('#slug-hint').textContent = 'Lowercase letters, numbers, and hyphens. Used for the Markdown and cover filenames — not the public URL.';
    updateImageUi();
    renderTagPicker();
    renderSelectedTags();
    updatePublicUrl();
  }

  function prepareExistingRecord(record) {
    setFieldsFromRecord(record);
    state.selectedTags = new Set(record.tags || []);
    state.imageData = null;
    state.imageName = '';
    state.removeImage = false;
    state.previewUrl = record.cover_url || '';
    state.slugTouched = true;
    field('field-slug').readOnly = true;
    $('#slug-hint').textContent = 'The file slug is fixed after creation. It names the Markdown and cover files, not the public URL.';
    updateImageUi();
    renderTagPicker();
    renderSelectedTags();
    updatePublicUrl();
  }

  // -------------------------------------------------------------------------
  // Navigating records
  // -------------------------------------------------------------------------

  function selectRecord(slug, force) {
    if (state.batching) return;
    if (!force && hasUnsavedChanges() && !window.confirm('You have unsaved changes. Discard them and open another record?')) return;
    var record = state.records.find(function (item) { return item.slug === slug; });
    if (!record) return;
    state.aboutDirty = false;
    showEditorView();
    state.mode = 'edit';
    state.slug = slug;
    state.original = record;
    prepareExistingRecord(record);
    state.dirty = false;
    clearNotice();
    clearCollectionNotice();
    updateHeader();
    renderRecordList();
    try { history.replaceState(null, '', '#' + encodeURIComponent(slug)); } catch (error) {}
  }

  function startNew(force) {
    if (state.batching) return;
    if (!force && hasUnsavedChanges() && !window.confirm('You have unsaved changes. Discard them and start a new record?')) return;
    state.aboutDirty = false;
    showEditorView();
    state.mode = 'new';
    state.slug = null;
    state.original = null;
    prepareNewRecord();
    state.dirty = false;
    clearNotice();
    clearCollectionNotice();
    updateHeader();
    renderRecordList();
    try { history.replaceState(null, '', window.location.pathname + window.location.search); } catch (error) {}
    window.setTimeout(function () { field('field-title').focus(); }, 30);
  }

  // -------------------------------------------------------------------------
  // Tag editor
  // -------------------------------------------------------------------------

  function allTagsInOrder() {
    var ordered = [];
    var seen = new Set();
    state.groups.forEach(function (group) {
      (group.tags || []).forEach(function (tag) {
        if (state.selectedTags.has(tag.key) && !seen.has(tag.key)) {
          ordered.push(tag.key);
          seen.add(tag.key);
        }
      });
    });
    state.selectedTags.forEach(function (key) { if (!seen.has(key)) ordered.push(key); });
    return ordered;
  }

  function tagMeta(key) {
    for (var i = 0; i < state.groups.length; i += 1) {
      var group = state.groups[i];
      for (var j = 0; j < (group.tags || []).length; j += 1) {
        if (group.tags[j].key === key) return group.tags[j];
      }
    }
    return null;
  }

  function allTaxonomyTags() {
    var tags = [];
    state.groups.forEach(function (group) {
      (group.tags || []).forEach(function (tag) { tags.push(tag); });
    });
    return tags;
  }

  function normaliseTagQuery(value) {
    return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function tagLabelFromInput(value) {
    var text = String(value || '').trim().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ');
    if (!text) return '';
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  function defaultTagDescription(label) {
    var text = String(label || '').trim();
    return /[.!?]$/.test(text) ? text : text + '.';
  }

  function findTagByKey(key) {
    var wanted = String(key || '').toLowerCase();
    return allTaxonomyTags().find(function (tag) { return tag.key.toLowerCase() === wanted; }) || null;
  }

  function findQuickAddMatch(raw) {
    var query = normaliseTagQuery(raw);
    if (!query) return null;
    var tags = allTaxonomyTags();
    var byKey = tags.find(function (tag) { return tag.key.toLowerCase() === query; });
    if (byKey) return byKey;
    var byLabel = tags.find(function (tag) { return normaliseTagQuery(tag.label) === query; });
    if (byLabel) return byLabel;
    var groupKey = tagAddGroup ? tagAddGroup.value : '';
    var slugPart = query;
    if (query.indexOf('/') !== -1) {
      groupKey = query.split('/')[0];
      slugPart = query.split('/').slice(1).join('/');
    }
    var slug = slugify(slugPart);
    if (groupKey && slug) {
      var byGroupSlug = findTagByKey(groupKey + '/' + slug);
      if (byGroupSlug) return byGroupSlug;
    }
    if (query.indexOf('/') === -1 && slug) {
      var bySlug = tags.filter(function (tag) { return tag.key.split('/')[1] === slug; });
      if (bySlug.length === 1) return bySlug[0];
    }
    return null;
  }

  function addTagToState(tag, groupKey) {
    var key = groupKey || tag.group || '';
    var group = state.groups.find(function (item) { return item.key === key; });
    if (!group) {
      group = { key: key, label: key, blurb: '', tags: [] };
      state.groups.push(group);
    }
    group.tags = group.tags || [];
    if (!group.tags.some(function (item) { return item.key === tag.key; })) {
      group.tags.push({
        key: tag.key,
        label: tag.label,
        description: tag.description || '',
        count: 0
      });
    }
    return group;
  }

  function renderTagSuggestions() {
    if (!tagAddSuggestions) return;
    tagAddSuggestions.replaceChildren();
    allTaxonomyTags().forEach(function (tag) {
      var option = document.createElement('option');
      option.value = tag.label || tag.key;
      option.label = tag.key;
      tagAddSuggestions.appendChild(option);
    });
  }

  function populateTagAddGroups() {
    if (!tagAddGroup) return;
    var groups = state.groups.filter(function (group) { return group.key !== 'other'; });
    var wanted = tagAddGroup.value;
    if (!wanted) {
      try { wanted = window.localStorage.getItem(TAG_GROUP_STORE) || ''; } catch (error) {}
    }
    tagAddGroup.replaceChildren();
    groups.forEach(function (group) {
      var option = document.createElement('option');
      option.value = group.key;
      option.textContent = group.label || group.key;
      tagAddGroup.appendChild(option);
    });
    if (!groups.some(function (group) { return group.key === wanted; })) {
      wanted = groups.some(function (group) { return group.key === 'theme'; })
        ? 'theme'
        : (groups[0] ? groups[0].key : '');
    }
    if (wanted) tagAddGroup.value = wanted;
  }

  function renderSelectedTags() {
    if (!selectedTagsEl) return;
    var keys = allTagsInOrder();
    selectedTagsEl.replaceChildren();
    if (!keys.length) {
      var empty = document.createElement('span');
      empty.className = 'selected-tags__empty';
      empty.textContent = 'No tags selected yet.';
      selectedTagsEl.appendChild(empty);
      return;
    }
    keys.forEach(function (key) {
      var meta = tagMeta(key);
      var label = meta ? meta.label : key;
      var chip = document.createElement('span');
      chip.className = 'tag-chip';
      var text = document.createElement('span');
      text.className = 'tag-chip__label';
      text.textContent = label;
      chip.appendChild(text);
      var remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'tag-chip__remove';
      remove.dataset.removeTag = key;
      remove.setAttribute('aria-label', 'Remove tag ' + label);
      remove.textContent = '×';
      chip.appendChild(remove);
      selectedTagsEl.appendChild(chip);
    });
  }

  function filterTagPicker() {
    var query = (tagSearch.value || '').trim().toLowerCase();
    var tokens = query ? query.split(/\s+/) : [];
    var visible = 0;
    var total = 0;
    $$('.tag-group', tagPicker).forEach(function (groupEl) {
      var groupVisible = 0;
      $$('.tag-option', groupEl).forEach(function (option) {
        total += 1;
        var haystack = (option.dataset.search || '').toLowerCase();
        var show = !tokens.length || tokens.every(function (token) { return haystack.indexOf(token) !== -1; });
        option.hidden = !show;
        if (show) {
          groupVisible += 1;
          visible += 1;
        }
      });
      groupEl.hidden = groupVisible === 0;
    });
    var note = $('#tag-match-note');
    if (note) {
      if (!tokens.length) note.textContent = total + ' tags across ' + state.groups.length + ' groups';
      else note.textContent = visible + ' of ' + total + ' tags match';
    }
  }

  function renderTagPicker() {
    if (!tagPicker) return;
    tagPicker.replaceChildren();
    state.groups.forEach(function (group) {
      var section = document.createElement('section');
      section.className = 'tag-group';
      section.dataset.group = group.key;

      var head = document.createElement('div');
      head.className = 'tag-group__head';
      var h3 = document.createElement('h3');
      h3.textContent = group.label || group.key;
      head.appendChild(h3);
      var count = document.createElement('span');
      count.className = 'tag-group__count';
      count.textContent = (group.tags || []).length + ' tags';
      head.appendChild(count);
      if (group.blurb) {
        var blurb = document.createElement('p');
        blurb.className = 'tag-group__blurb';
        blurb.textContent = group.blurb;
        head.appendChild(blurb);
      }
      section.appendChild(head);

      var options = document.createElement('div');
      options.className = 'tag-options';
      (group.tags || []).forEach(function (tag) {
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'tag-option';
        button.dataset.tag = tag.key;
        button.dataset.search = [tag.label, tag.key, tag.description].join(' ').toLowerCase();
        button.title = tag.description || tag.key;
        button.setAttribute('aria-pressed', state.selectedTags.has(tag.key) ? 'true' : 'false');
        var label = document.createElement('span');
        label.className = 'tag-option__label';
        label.textContent = tag.label || tag.key;
        button.appendChild(label);
        var key = document.createElement('span');
        key.className = 'tag-option__key';
        key.textContent = tag.key;
        button.appendChild(key);
        options.appendChild(button);
      });
      section.appendChild(options);
      tagPicker.appendChild(section);
    });
    renderTagSuggestions();
    populateTagAddGroups();
    filterTagPicker();
  }

  function toggleTag(key, pressed) {
    if (pressed) state.selectedTags.add(key);
    else state.selectedTags.delete(key);
    var option = $$('.tag-option', tagPicker).find(function (item) { return item.dataset.tag === key; });
    if (option) option.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    renderSelectedTags();
    setDirty(true);
  }

  function selectExistingTag(tag) {
    var wasSelected = state.selectedTags.has(tag.key);
    state.selectedTags.add(tag.key);
    var option = $$('.tag-option', tagPicker).find(function (item) { return item.dataset.tag === tag.key; });
    if (option) option.setAttribute('aria-pressed', 'true');
    renderSelectedTags();
    if (!wasSelected) setDirty(true);
    toast(wasSelected ? 'Already selected: ' + (tag.label || tag.key) + '.' : 'Added existing tag ' + (tag.label || tag.key) + '.');
  }

  function submitQuickTag() {
    if (quickAddBusy || !tagAddInput) return;
    var raw = tagAddInput.value.trim();
    if (!raw) {
      tagAddInput.focus();
      return;
    }
    clearNotice();
    var existing = findQuickAddMatch(raw);
    if (existing) {
      selectExistingTag(existing);
      tagAddInput.value = '';
      tagAddInput.focus();
      return;
    }

    var groupKey;
    var slugSource;
    var label;
    if (raw.indexOf('/') !== -1) {
      groupKey = raw.split('/')[0].trim();
      slugSource = raw.split('/').slice(1).join('/').trim();
      label = tagLabelFromInput(slugSource);
    } else {
      groupKey = tagAddGroup ? tagAddGroup.value : '';
      slugSource = raw;
      label = tagLabelFromInput(raw);
    }
    var groups = state.groups.filter(function (group) { return group.key !== 'other'; });
    if (!groupKey || !groups.some(function (group) { return group.key === groupKey; })) {
      showNotice('Choose a group for the new tag, or type group/slug using an existing group.');
      if (tagAddGroup) tagAddGroup.focus();
      return;
    }
    var slug = slugify(slugSource);
    if (!slug) {
      showNotice('That tag name has no letters or numbers to build a slug from.');
      tagAddInput.focus();
      return;
    }
    if (tagAddGroup) tagAddGroup.value = groupKey;
    try { window.localStorage.setItem(TAG_GROUP_STORE, groupKey); } catch (error) {}

    var key = groupKey + '/' + slug;
    var existingByKey = findTagByKey(key);
    if (existingByKey) {
      selectExistingTag(existingByKey);
      tagAddInput.value = '';
      tagAddInput.focus();
      return;
    }

    var description = defaultTagDescription(label);
    quickAddBusy = true;
    if (tagAddButton) tagAddButton.disabled = true;
    if (tagAddInput) tagAddInput.disabled = true;
    if (tagAddGroup) tagAddGroup.disabled = true;
    api('/api/tags', { method: 'POST', json: { key: key, label: label, description: description } })
      .then(function (result) {
        var targetGroup = addTagToState(result, groupKey);
        state.selectedTags.add(result.key);
        tagAddInput.value = '';
        renderTagPicker();
        renderSelectedTags();
        setDirty(true);
        toast('Created new tag ' + result.label + ' in ' + (targetGroup.label || groupKey) + '.');
      })
      .catch(function (error) {
        showNotice(formatError(error));
      })
      .finally(function () {
        quickAddBusy = false;
        if (tagAddButton) tagAddButton.disabled = false;
        if (tagAddInput) {
          tagAddInput.disabled = false;
          tagAddInput.focus();
        }
        if (tagAddGroup) tagAddGroup.disabled = false;
      });
  }

  function populateTagGroups() {
    tagGroup.replaceChildren();
    state.groups.filter(function (group) { return group.key !== 'other'; }).forEach(function (group) {
      var option = document.createElement('option');
      option.value = group.key;
      option.textContent = group.label || group.key;
      tagGroup.appendChild(option);
    });
    updateTagPrefix();
  }

  function updateTagPrefix() {
    var prefix = $('#tag-key-prefix');
    if (prefix && tagGroup.value) prefix.textContent = tagGroup.value + '/';
  }

  function openTagDialog() {
    if (!tagDialog) return;
    populateTagGroups();
    if (tagAddGroup && tagAddGroup.value) tagGroup.value = tagAddGroup.value;
    updateTagPrefix();
    tagSlug.value = '';
    tagLabel.value = '';
    tagDescription.value = '';
    tagMessage.hidden = true;
    tagMessage.textContent = '';
    if (typeof tagDialog.showModal === 'function') tagDialog.showModal();
    else tagDialog.setAttribute('open', '');
    window.setTimeout(function () { tagSlug.focus(); }, 30);
  }

  function closeTagDialog() {
    if (!tagDialog) return;
    if (typeof tagDialog.close === 'function') tagDialog.close();
    else tagDialog.removeAttribute('open');
  }

  // -------------------------------------------------------------------------
  // Image handling
  // -------------------------------------------------------------------------

  function handleImageFile(file) {
    if (!file) return;
    if (!file.type || file.type.indexOf('image/') !== 0) {
      showNotice('Please choose an image file (JPEG, PNG, WebP, GIF, or AVIF).');
      return;
    }
    if (file.size > 40 * 1024 * 1024) {
      showNotice('That image is over 40 MB. Please use a smaller original.');
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      state.imageData = reader.result;
      state.imageName = file.name || 'upload.jpg';
      state.removeImage = false;
      state.previewUrl = state.imageData;
      updateImageUi();
      clearNotice();
      setDirty(true);
    };
    reader.onerror = function () { showNotice('Could not read that image file.'); };
    reader.readAsDataURL(file);
  }

  // -------------------------------------------------------------------------
  // Form values and save
  // -------------------------------------------------------------------------

  function inputValue(id) { return field(id).value.trim(); }

  function integerValue(id) {
    var value = inputValue(id);
    if (value === '') return null;
    var number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function collectRecord() {
    syncAllRichEditors();
    var authors = field('field-authors').value.split('\n').map(function (item) { return item.trim(); }).filter(Boolean);
    return {
      title: field('field-title').value.trim(),
      slug: field('field-slug').value.trim(),
      authors: authors.filter(function (item, index, all) { return all.indexOf(item) === index; }),
      shelf_location: field('field-shelf-location').value.trim(),
      date: field('field-date').value,
      series: field('field-series').value.trim(),
      series_index: integerValue('field-series-index'),
      pages: integerValue('field-pages'),
      language: field('field-language').value.trim(),
      acquired_from: field('field-acquired-from').value.trim(),
      hidden: field('field-hidden').checked,
      sample: field('field-sample').checked,
      tags: allTagsInOrder(),
      body: field('field-body').value.replace(/\r\n/g, '\n'),
      image: state.imageData ? { name: state.imageName || 'upload.jpg', data: state.imageData } : null,
      remove_image: Boolean(state.removeImage && !state.imageData)
    };
  }

  function validateRecord(record) {
    var errors = [];
    if (!record.title) errors.push('Title is required.');
    var slug = record.slug || slugify(record.title);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) errors.push('File slug must use lowercase letters, numbers, and single hyphens.');
    if (!record.date) errors.push('Filed date is required.');
    if (!record.tags.length) errors.push('Choose at least one tag.');
    if (record.pages !== null && record.pages < 0) errors.push('Pages cannot be negative.');
    if (record.series_index !== null && record.series_index < 0) errors.push('Series index cannot be negative.');
    return errors;
  }

  function handleSave(event) {
    if (event) event.preventDefault();
    if (state.saving) return Promise.resolve(false);
    clearNotice();
    var payload = collectRecord();
    if (state.mode === 'new' && !payload.slug) payload.slug = slugify(payload.title);
    var errors = validateRecord(payload);
    if (errors.length) {
      showNotice(errors.join('\n'));
      return Promise.resolve(false);
    }
    var wasNew = state.mode === 'new';
    setBusy(true);
    var path = wasNew ? '/api/records' : '/api/records/' + encodeURIComponent(state.slug);
    var method = wasNew ? 'POST' : 'PUT';
    return api(path, { method: method, json: payload })
      .then(function (result) {
        return api('/api/state').then(function (data) {
          applyState(data);
          selectRecord(result.slug, true);
          toast(wasNew ? 'Record created.' : 'Changes saved.');
          if (result.output && result.output.indexOf('WARN') !== -1) {
            showNotice(result.output, 'ok');
          }
        });
      })
      .then(function () { return true; })
      .catch(function (error) {
        showNotice(formatError(error));
        return false;
      })
      .finally(function () {
        setBusy(false);
      });
  }

  function handleDelete() {
    if (state.mode !== 'edit' || !state.slug) return;
    var record = state.records.find(function (item) { return item.slug === state.slug; });
    var name = record ? record.title : state.slug;
    if (!window.confirm('Delete “' + name + '” and its image? This cannot be undone.')) return;
    clearNotice();
    setBusy(true);
    api('/api/records/' + encodeURIComponent(state.slug), { method: 'DELETE' })
      .then(function () {
        return api('/api/state').then(function (data) {
          applyState(data);
          showIndexView(true);
          toast('Deleted “' + name + '”.');
        });
      })
      .catch(function (error) { showNotice(formatError(error)); })
      .finally(function () { setBusy(false); });
  }

  function handleReload() {
    if (hasUnsavedChanges() && !window.confirm('Discard unsaved changes and reload from disk?')) return;
    var wasSlug = state.mode === 'edit' ? state.slug : null;
    var wasIndex = state.view === 'index';
    var wasAbout = state.view === 'about';
    api('/api/state').then(function (data) {
      applyState(data);
      if (wasAbout) {
        state.aboutDirty = false;
        showAboutView();
        populateAboutForm();
        updateAboutStatus();
      } else if (wasIndex) showIndexView(true);
      else if (wasSlug && state.records.some(function (item) { return item.slug === wasSlug; })) selectRecord(wasSlug, true);
      else if (state.records.length) selectRecord(state.records[0].slug, true);
      else startNew(true);
      toast('Reloaded from disk.');
    }).catch(function (error) { showNotice(formatError(error)); });
  }

  function handleValidate() {
    clearNotice();
    api('/api/check', { method: 'POST', json: {} })
      .then(function (result) { showNotice(result.output || 'Vault check passed.', 'ok'); })
      .catch(function (error) { showNotice(formatError(error)); });
  }

  // -------------------------------------------------------------------------
  // Publishing to Cloudflare
  // -------------------------------------------------------------------------

  function setPublishStatus(message, kind) {
    if (!publishStatus) return;
    publishStatus.textContent = message;
    publishStatus.className = 'publish-dialog__status' + (kind ? ' is-' + kind : '');
  }

  function setPublishBusy(busy) {
    publishing = busy;
    if (publishButton) {
      publishButton.disabled = busy;
      publishButton.setAttribute('aria-busy', busy ? 'true' : 'false');
    }
    if (publishDialog) publishDialog.setAttribute('aria-busy', busy ? 'true' : 'false');
    if (publishClose) publishClose.disabled = busy;
    if (publishDone) publishDone.disabled = busy;
  }

  function showPublishDialog() {
    if (!publishDialog || publishDialog.open) return;
    if (typeof publishDialog.showModal === 'function') publishDialog.showModal();
    else publishDialog.setAttribute('open', '');
  }

  function closePublishDialog() {
    if (!publishDialog || publishing) return;
    if (typeof publishDialog.close === 'function') publishDialog.close();
    else publishDialog.removeAttribute('open');
  }

  function startPublish() {
    if (publishing || !publishDialog) return;
    publishTitle.textContent = 'Publishing site';
    publishLede.textContent = 'Validating the catalog, building the site, and uploading it to Cloudflare.';
    setPublishStatus('Publishing… This usually takes a few seconds.', 'busy');
    publishLog.textContent = '';
    publishLogDetails.hidden = true;
    publishLogDetails.open = false;
    publishViewSite.hidden = true;
    publishDone.textContent = 'Close';
    setPublishBusy(true);
    showPublishDialog();
    api('/api/deploy', { method: 'POST', json: {} })
      .then(function (result) {
        setPublishBusy(false);
        publishTitle.textContent = 'Site published';
        publishLede.textContent = 'The latest changes are live on Cloudflare.';
        setPublishStatus('Published successfully to ' + (result.url || PUBLISH_URL), 'ok');
        publishLog.textContent = result.output || '(no output)';
        publishLogDetails.hidden = false;
        publishLogDetails.open = false;
        publishViewSite.href = result.url || PUBLISH_URL;
        publishViewSite.hidden = false;
        publishDone.textContent = 'Done';
        toast('Site published to Cloudflare.');
      })
      .catch(function (error) {
        setPublishBusy(false);
        publishTitle.textContent = 'Publish failed';
        publishLede.textContent = error && error.status === 409
          ? 'Another publish is already running. Wait for it to finish, then try again.'
          : 'The live site was not updated. Your local files are unchanged.';
        setPublishStatus((error && error.message) || 'Publishing failed.', 'error');
        var output = error && error.data && error.data.output ? error.data.output : '';
        publishLog.textContent = output || ((error && error.message) || '');
        publishLogDetails.hidden = false;
        publishLogDetails.open = Boolean(output);
        publishViewSite.hidden = true;
        publishDone.textContent = 'Close';
        toast('Publish failed — check the log.');
      });
  }

  function handlePublish() {
    if (publishing) return;
    if (state.saving || state.aboutSaving) {
      toast('Wait for the current save to finish.');
      return;
    }
    if (state.view === 'about' && state.aboutDirty) {
      toast('Saving the About page before publishing…');
      handleAboutSave().then(function (saved) {
        if (saved) startPublish();
      });
      return;
    }
    if (state.dirty) {
      if (state.view !== 'editor') {
        toast('Save your changes before publishing.');
        return;
      }
      toast('Saving your changes before publishing…');
      handleSave().then(function (saved) {
        if (saved) startPublish();
      });
      return;
    }
    startPublish();
  }

  function submitTag(event) {
    event.preventDefault();
    tagMessage.hidden = true;
    var group = tagGroup.value;
    var slug = slugify(tagSlug.value);
    var label = tagLabel.value.trim();
    var description = tagDescription.value.trim();
    var error = '';
    if (!group) error = 'Choose a group.';
    else if (!slug) error = 'Enter a tag slug.';
    else if (!label) error = 'Enter a label.';
    else if (!description) error = 'Enter a short description.';
    if (error) {
      tagMessage.textContent = error;
      tagMessage.hidden = false;
      return;
    }
    var key = group + '/' + slug;
    var submit = tagForm.querySelector('button[type="submit"]');
    if (submit) submit.disabled = true;
    api('/api/tags', { method: 'POST', json: { key: key, label: label, description: description } })
      .then(function (result) {
        addTagToState(result, result.group);
        state.selectedTags.add(result.key);
        closeTagDialog();
        renderTagPicker();
        renderSelectedTags();
        setDirty(true);
        toast('Added tag ' + result.key + '.');
      })
      .catch(function (errorValue) {
        tagMessage.textContent = formatError(errorValue);
        tagMessage.hidden = false;
      })
      .finally(function () { if (submit) submit.disabled = false; });
  }

  function readFileAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(new Error('Could not read this file.')); };
      reader.readAsDataURL(file);
    });
  }

  function titleFromFileName(name) {
    var base = String(name || '')
      .replace(/\.[^.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return base || 'Imported cover';
  }

  function uniqueBatchSlug(name, taken) {
    var root = slugify(titleFromFileName(name)) || 'imported-cover';
    var candidate = root;
    var counter = 2;
    while (taken.has(candidate)) {
      candidate = root + '-' + counter;
      counter += 1;
    }
    taken.add(candidate);
    return candidate;
  }

  function nextBatchShelfStart() {
    var numbers = state.records.map(function (record) {
      return String(record.shelf_location || '').trim();
    }).filter(function (value) {
      return /^\d+$/.test(value);
    }).map(Number);
    return numbers.length ? Math.max.apply(null, numbers) + 1 : 1;
  }

  async function handleBatchImages(files) {
    if (state.batching) return;
    var list = Array.prototype.slice.call(files || []);
    if (!list.length) return;
    clearNotice();
    clearCollectionNotice();
    state.batching = true;
    if (batchAddImages) {
      batchAddImages.disabled = true;
      batchAddImages.textContent = 'Adding 0 / ' + list.length + '…';
    }
    var taken = new Set(state.records.map(function (record) { return record.slug; }));
    var nextShelf = nextBatchShelfStart();
    var tags = (state.defaults.tags || []).filter(function (tag) { return tag !== 'content/r18'; });
    var created = [];
    var failures = [];
    for (var i = 0; i < list.length; i += 1) {
      var file = list[i];
      if (batchAddImages) batchAddImages.textContent = 'Adding ' + (i + 1) + ' / ' + list.length + '…';
      if (!file || !file.type || file.type.indexOf('image/') !== 0) {
        failures.push((file && file.name ? file.name : 'file') + ': not an image');
        continue;
      }
      if (file.size > 40 * 1024 * 1024) {
        failures.push(file.name + ': over 40 MB');
        continue;
      }
      try {
        var dataUrl = await readFileAsDataUrl(file);
        var shelfLocation = String(nextShelf).padStart(3, '0');
        nextShelf += 1;
        var payload = {
          title: titleFromFileName(file.name),
          slug: uniqueBatchSlug(file.name, taken),
          authors: [],
          shelf_location: shelfLocation,
          sample: false,
          hidden: true,
          date: state.defaults.date || '',
          series: '',
          series_index: null,
          pages: null,
          language: '',
          acquired_from: '',
          tags: tags.slice(),
          body: '',
          image: { name: file.name || 'cover.jpg', data: dataUrl },
          remove_image: false
        };
        await api('/api/records', { method: 'POST', json: payload });
        created.push(payload.slug);
      } catch (error) {
        failures.push(file.name + ': ' + (error && error.message ? error.message : 'could not add'));
      }
    }
    try {
      if (created.length) {
        var data = await api('/api/state');
        applyState(data);
        setSearch('');
      }
    } catch (error) {
      failures.push('reload: ' + (error && error.message ? error.message : 'could not reload'));
    }
    state.batching = false;
    if (batchAddImages) {
      batchAddImages.disabled = false;
      batchAddImages.textContent = 'Batch add images';
    }
    var lines = [];
    if (created.length) {
      lines.push('Added ' + created.length + ' hidden draft record' + (created.length === 1 ? '' : 's') + '. Click any row to edit its details, then uncheck Hide when ready.');
    }
    if (failures.length) {
      lines.push(failures.length + ' image' + (failures.length === 1 ? '' : 's') + ' could not be added: ' + failures.slice(0, 3).join('; ') + (failures.length > 3 ? '…' : ''));
    }
    if (lines.length) {
      showCollectionNotice(lines.join('\n'), failures.length ? 'error' : 'ok');
      toast(created.length ? 'Added ' + created.length + ' hidden draft record' + (created.length === 1 ? '' : 's') + '.' : 'No images were added.');
    }
  }

  // -------------------------------------------------------------------------
  // Event wiring
  // -------------------------------------------------------------------------

  function bindEvents() {
    form.addEventListener('submit', handleSave);
    form.addEventListener('input', function (event) {
      var target = event.target;
      if (!target || target.id === 'tag-search' || target.id.indexOf('tag-add-') === 0) return;
      if (target.id === 'field-slug') state.slugTouched = true;
      if (target.id === 'field-title') {
        if (state.mode === 'new' && !state.slugTouched) field('field-slug').value = slugify(target.value);
        var heading = $('#editor-title');
        if (heading) heading.textContent = target.value.trim() || (state.mode === 'new' ? 'New record' : 'Untitled');
        updatePublicUrl();
      }
      setDirty(true);
    });
    form.addEventListener('change', function (event) {
      if (!event.target || event.target.id === 'tag-search' || event.target.id.indexOf('tag-add-') === 0) return;
      setDirty(true);
    });

    collectionRows.addEventListener('click', function (event) {
      var row = event.target.closest('tr[data-slug]');
      if (!row) return;
      var selection = window.getSelection ? String(window.getSelection()).trim() : '';
      if (selection) return;
      selectRecord(row.dataset.slug);
    });
    recordList.addEventListener('click', function (event) {
      var button = event.target.closest('.record-item');
      if (button) selectRecord(button.dataset.slug);
    });
    recordSearch.addEventListener('input', function () {
      setSearch(recordSearch.value);
    });
    tableSearch.addEventListener('input', function () {
      setSearch(tableSearch.value);
    });
    $('#new-record').addEventListener('click', function () { startNew(); });
    tableNewRecord.addEventListener('click', function () { startNew(); });
    backToRecords.addEventListener('click', function () { showIndexView(); });
    if (brandHome) {
      brandHome.addEventListener('click', function (event) {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        showIndexView();
      });
    }
    $$('[data-edit-about]').forEach(function (button) {
      button.addEventListener('click', function (event) {
        event.preventDefault();
        openAboutView();
      });
    });
    if (aboutBack) aboutBack.addEventListener('click', function () { showIndexView(); });
    if (aboutForm) {
      aboutForm.addEventListener('submit', handleAboutSave);
      aboutForm.addEventListener('input', function () { setAboutDirty(true); });
      aboutForm.addEventListener('change', function () { setAboutDirty(true); });
    }
    if (batchAddImages && batchImageInput) {
      batchAddImages.addEventListener('click', function () {
        if (state.batching) return;
        batchImageInput.click();
      });
      batchImageInput.addEventListener('change', function () {
        var files = Array.prototype.slice.call(batchImageInput.files || []);
        batchImageInput.value = '';
        if (files.length) handleBatchImages(files);
      });
    }
    $('#delete-record').addEventListener('click', handleDelete);
    $('#refresh-state').addEventListener('click', handleReload);
    $('#validate-vault').addEventListener('click', handleValidate);

    // Tags
    tagSearch.addEventListener('input', filterTagPicker);
    tagAddButton.addEventListener('click', submitQuickTag);
    tagAddInput.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault();
        submitQuickTag();
      }
    });
    tagAddGroup.addEventListener('change', function () {
      try { window.localStorage.setItem(TAG_GROUP_STORE, tagAddGroup.value); } catch (error) {}
    });
    tagPicker.addEventListener('click', function (event) {
      var option = event.target.closest('.tag-option');
      if (!option) return;
      toggleTag(option.dataset.tag, option.getAttribute('aria-pressed') !== 'true');
    });
    selectedTagsEl.addEventListener('click', function (event) {
      var remove = event.target.closest('[data-remove-tag]');
      if (!remove) return;
      var key = remove.dataset.removeTag;
      state.selectedTags.delete(key);
      var option = $$('.tag-option', tagPicker).find(function (item) { return item.dataset.tag === key; });
      if (option) option.setAttribute('aria-pressed', 'false');
      renderSelectedTags();
      setDirty(true);
    });
    $('#add-tag-open').addEventListener('click', openTagDialog);
    $('#tag-close').addEventListener('click', closeTagDialog);
    $('#tag-cancel').addEventListener('click', closeTagDialog);
    tagGroup.addEventListener('change', updateTagPrefix);
    tagForm.addEventListener('submit', submitTag);
    tagDialog.addEventListener('click', function (event) {
      if (event.target === tagDialog) closeTagDialog();
    });

    // Publish
    if (publishButton) publishButton.addEventListener('click', handlePublish);
    if (publishClose) publishClose.addEventListener('click', closePublishDialog);
    if (publishDone) publishDone.addEventListener('click', closePublishDialog);
    if (publishDialog) {
      publishDialog.addEventListener('cancel', function (event) {
        if (publishing) event.preventDefault();
      });
      publishDialog.addEventListener('click', function (event) {
        if (event.target === publishDialog) closePublishDialog();
      });
    }

    // Images
    $('#image-choose').addEventListener('click', function () { fileInput.click(); });
    fileInput.addEventListener('change', function () {
      handleImageFile(fileInput.files && fileInput.files[0]);
      fileInput.value = '';
    });
    $('#image-remove').addEventListener('click', function () {
      state.imageData = null;
      state.imageName = '';
      state.removeImage = true;
      state.previewUrl = '';
      updateImageUi();
      setDirty(true);
    });
    imageDrop.addEventListener('dragover', function (event) {
      event.preventDefault();
      imageDrop.classList.add('is-dragging');
    });
    imageDrop.addEventListener('dragleave', function (event) {
      if (!imageDrop.contains(event.relatedTarget)) imageDrop.classList.remove('is-dragging');
    });
    imageDrop.addEventListener('drop', function (event) {
      event.preventDefault();
      imageDrop.classList.remove('is-dragging');
      var files = event.dataTransfer && event.dataTransfer.files;
      if (files && files.length) handleImageFile(files[0]);
    });

    document.addEventListener('keydown', function (event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (!state.saving) handleSave();
      }
    });
    window.addEventListener('beforeunload', function (event) {
      if (!hasUnsavedChanges()) return;
      event.preventDefault();
      event.returnValue = '';
    });
    window.addEventListener('hashchange', handleHashChange);
  }

  // -------------------------------------------------------------------------
  // Boot
  // -------------------------------------------------------------------------

  function boot() {
    initRichEditors();
    bindEvents();
    api('/api/state').then(function (data) {
      applyState(data);
      var wanted = null;
      try { wanted = decodeURIComponent(window.location.hash.replace(/^#/, '')); } catch (error) {}
      var record = wanted ? state.records.find(function (item) { return item.slug === wanted; }) : null;
      if (wanted === 'about') openAboutView(true);
      else if (record) selectRecord(record.slug, true);
      else showIndexView(true);
    }).catch(function (error) {
      showNotice('Could not load the catalog: ' + formatError(error));
      if (recordList) recordList.replaceChildren();
      if (collectionSummary) collectionSummary.textContent = 'Could not load the catalog.';
      if (collectionRows) {
        collectionRows.replaceChildren();
        var row = document.createElement('tr');
        var cell = document.createElement('td');
        cell.colSpan = 7;
        cell.className = 'table-empty';
        cell.textContent = 'Could not load the catalog: ' + formatError(error);
        row.appendChild(cell);
        collectionRows.appendChild(row);
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
