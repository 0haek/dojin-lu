(function () {
  'use strict';

  var root = document.documentElement;
  var ageKey = root.getAttribute('data-age-key') || 'dojin-lu:age-ok:v1';
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function normalize(value) {
    return String(value || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  }

  function groupOf(tag) {
    var parts = String(tag).split('/');
    return parts.length > 1 ? parts[0] : 'other';
  }

  function setupAgeGate() {
    var gate = document.getElementById('age-gate');
    if (!gate) return;

    var accept = gate.querySelector('[data-age-accept]');
    var isOpen = function () {
      return !root.classList.contains('age-ok');
    };

    function focusables() {
      return Array.prototype.slice.call(gate.querySelectorAll('a[href], button:not([disabled])')).filter(function (el) {
        return el.offsetParent !== null;
      });
    }

    if (!isOpen()) return;

    window.setTimeout(function () {
      if (isOpen() && accept) accept.focus({ preventScroll: true });
    }, 60);

    document.addEventListener('keydown', function (event) {
      if (!isOpen() || event.key !== 'Tab') return;
      var items = focusables();
      if (!items.length) return;
      var first = items[0];
      var last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || !gate.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !gate.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    });

    if (accept) {
      accept.addEventListener('click', function (event) {
        event.preventDefault();
        try {
          window.localStorage.setItem(ageKey, '1');
        } catch (error) {}
        root.classList.add('age-ok');
        var main = document.getElementById('main');
        if (main) main.focus({ preventScroll: true });
      });
    }
  }

  function setupNavDrawer() {
    var drawers = Array.prototype.slice.call(document.querySelectorAll('.nav-drawer'));
    if (!drawers.length) return;

    document.addEventListener('click', function (event) {
      drawers.forEach(function (drawer) {
        if (drawer.open && !drawer.contains(event.target)) drawer.open = false;
      });
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') drawers.forEach(function (drawer) { drawer.open = false; });
    });
    drawers.forEach(function (drawer) {
      drawer.addEventListener('click', function (event) {
        if (event.target.closest('a')) drawer.open = false;
      });
    });
  }

  function setupTheme() {
    var key = 'dojin-lu:theme';
    var buttons = Array.prototype.slice.call(document.querySelectorAll('[data-theme-toggle]'));
    if (!buttons.length) return;
    var media = window.matchMedia('(prefers-color-scheme: dark)');

    function storedTheme() {
      try {
        var value = window.localStorage.getItem(key);
        return value === 'dark' || value === 'light' ? value : null;
      } catch (error) {
        return null;
      }
    }

    function applyTheme(theme, persist) {
      var dark = theme === 'dark';
      root.setAttribute('data-theme', dark ? 'dark' : 'light');
      if (persist) {
        try {
          window.localStorage.setItem(key, dark ? 'dark' : 'light');
        } catch (error) {}
      }
      buttons.forEach(function (button) {
        button.setAttribute('aria-pressed', String(dark));
        button.setAttribute('title', dark ? 'Switch to light theme' : 'Switch to dark theme');
      });
      var meta = document.getElementById('theme-color');
      if (meta) meta.setAttribute('content', dark ? '#131512' : '#f4f2ec');
    }

    applyTheme(
      storedTheme() || root.getAttribute('data-theme') || (media.matches ? 'dark' : 'light'),
      false
    );

    buttons.forEach(function (button) {
      button.addEventListener('click', function () {
        applyTheme(root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark', true);
      });
    });

    if (media.addEventListener) {
      media.addEventListener('change', function (event) {
        if (!storedTheme()) applyTheme(event.matches ? 'dark' : 'light', false);
      });
    } else if (media.addListener) {
      media.addListener(function (event) {
        if (!storedTheme()) applyTheme(event.matches ? 'dark' : 'light', false);
      });
    }
  }

  function setupArchive() {
    var app = document.getElementById('archive-app');
    if (!app) return;

    var grid = document.getElementById('comic-grid');
    var search = document.getElementById('archive-search');
    var sortSelect = document.getElementById('sort-select');
    var viewButtons = Array.prototype.slice.call(app.querySelectorAll('[data-view]'));
    var resultsCount = document.getElementById('results-count');
    var resultsWord = document.getElementById('results-word');
    var emptyState = document.getElementById('empty-state');
    var activeBar = document.getElementById('active-bar');
    var filterPanel = document.getElementById('filter-panel');
    var openFiltersButton = document.getElementById('open-filters');
    var closeFiltersButton = document.getElementById('filters-close');
    var scrim = document.getElementById('filter-scrim');
    var filterBadge = document.getElementById('filter-count');
    var facetItems = Array.prototype.slice.call(app.querySelectorAll('[data-facet-item]'));
    var allowedSorts = ['shelf', 'title', 'author', 'newest'];
    var params = new URLSearchParams(window.location.search);
    var requestedSort = params.get('sort') === 'creator' ? 'author' : params.get('sort');

    var cards = Array.prototype.slice.call(grid.querySelectorAll('[data-card]')).map(function (el) {
      return {
        el: el,
        title: el.dataset.title || '',
        author: el.dataset.author || '',
        shelf: el.dataset.shelf || '',
        date: el.dataset.catalogued || '',
        tags: new Set((el.dataset.tags || '').split('|').filter(Boolean)),
        search: normalize(el.dataset.search || '')
      };
    });

    var knownTags = new Set();
    var labelMap = new Map();
    facetItems.forEach(function (item) {
      var tag = item.getAttribute('data-facet-item');
      var label = item.querySelector('.facet-item__text');
      knownTags.add(tag);
      labelMap.set(tag, label ? label.textContent.trim() : tag);
    });

    var state = {
      q: params.get('q') || '',
      tags: new Set(),
      not: new Set(),
      sort: allowedSorts.indexOf(requestedSort) !== -1 ? requestedSort : 'shelf',
      view: params.get('view') === 'list' ? 'list' : 'grid'
    };
    params.getAll('tag').forEach(function (tag) {
      if (knownTags.has(tag)) state.tags.add(tag);
    });
    params.getAll('not').forEach(function (tag) {
      if (knownTags.has(tag) && !state.tags.has(tag)) state.not.add(tag);
    });

    search.value = state.q;
    sortSelect.value = state.sort;
    grid.classList.toggle('is-list', state.view === 'list');
    viewButtons.forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.view === state.view));
    });

    function compareShelf(a, b) {
      return (a.shelf || '').localeCompare(b.shelf || '', undefined, { numeric: true, sensitivity: 'base' }) ||
        a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
    }

    function compareCards(a, b) {
      if (state.sort === 'title') {
        return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }) || compareShelf(a, b);
      }
      if (state.sort === 'author') {
        return a.author.localeCompare(b.author, undefined, { sensitivity: 'base' }) ||
          a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }) ||
          compareShelf(a, b);
      }
      if (state.sort === 'newest') {
        return (b.date || '').localeCompare(a.date || '') || compareShelf(a, b);
      }
      return compareShelf(a, b);
    }

    function matchesQuery(card, tokens) {
      return tokens.every(function (token) { return card.search.indexOf(token) !== -1; });
    }

    function matchesExclusions(card, ignoreTag) {
      var excluded = false;
      state.not.forEach(function (tag) {
        if (tag !== ignoreTag && card.tags.has(tag)) excluded = true;
      });
      return !excluded;
    }

    function matchesGroups(card, ignoreGroup, requiredTag) {
      if (requiredTag && !card.tags.has(requiredTag)) return false;
      var grouped = new Map();
      state.tags.forEach(function (tag) {
        var group = groupOf(tag);
        if (!grouped.has(group)) grouped.set(group, []);
        grouped.get(group).push(tag);
      });
      var passed = true;
      grouped.forEach(function (tags, group) {
        if (group === ignoreGroup) return;
        var hit = tags.some(function (tag) { return card.tags.has(tag); });
        if (!hit) passed = false;
      });
      return passed;
    }

    function syncFacetUI() {
      facetItems.forEach(function (item) {
        var tag = item.getAttribute('data-facet-item');
        var checkbox = item.querySelector('[data-filter-tag]');
        var notButton = item.querySelector('[data-exclude-tag]');
        var included = state.tags.has(tag);
        var excluded = state.not.has(tag);
        checkbox.checked = included;
        notButton.setAttribute('aria-pressed', String(excluded));
        item.classList.toggle('is-included', included);
        item.classList.toggle('is-excluded', excluded);
      });
    }

    function syncURL() {
      var url = new URL(window.location.href);
      var next = new URLSearchParams();
      var trimmedQuery = state.q.trim();
      if (trimmedQuery) next.set('q', trimmedQuery);
      Array.from(state.tags).sort().forEach(function (tag) { next.append('tag', tag); });
      Array.from(state.not).sort().forEach(function (tag) { next.append('not', tag); });
      if (state.sort !== 'shelf') next.set('sort', state.sort);
      if (state.view !== 'grid') next.set('view', state.view);
      var query = next.toString();
      url.search = query ? '?' + query : '';
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    }

    function updateActiveBar() {
      activeBar.replaceChildren();
      var activeCount = state.tags.size + state.not.size;
      activeBar.hidden = activeCount === 0;
      if (!activeCount) return;

      var label = document.createElement('span');
      label.className = 'active-bar__label';
      label.textContent = 'Active filters';
      activeBar.appendChild(label);

      function addChip(tag, kind) {
        var isNot = kind === 'not';
        var text = labelMap.get(tag) || tag;
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'active-chip active-chip--' + groupOf(tag) + (isNot ? ' active-chip--not' : '');
        button.dataset.removeTag = tag;
        button.dataset.kind = kind;
        button.setAttribute('aria-label', 'Remove ' + (isNot ? 'excluded ' : '') + 'tag ' + text);

        var name = document.createElement('span');
        name.textContent = (isNot ? 'not ' : '') + text;
        button.appendChild(name);

        var cross = document.createElement('span');
        cross.className = 'active-chip__x';
        cross.setAttribute('aria-hidden', 'true');
        cross.textContent = '×';
        button.appendChild(cross);
        activeBar.appendChild(button);
      }

      Array.from(state.tags).sort().forEach(function (tag) { addChip(tag, 'tag'); });
      Array.from(state.not).sort().forEach(function (tag) { addChip(tag, 'not'); });

      var clear = document.createElement('button');
      clear.type = 'button';
      clear.className = 'active-bar__clear text-button';
      clear.setAttribute('data-clear-all', 'true');
      clear.textContent = 'Clear all';
      activeBar.appendChild(clear);
    }

    function updateCounts(tokens) {
      facetItems.forEach(function (item) {
        var tag = item.getAttribute('data-facet-item');
        var group = groupOf(tag);
        var count = 0;
        cards.forEach(function (card) {
          if (!matchesQuery(card, tokens)) return;
          if (!matchesExclusions(card, tag)) return;
          if (!matchesGroups(card, group, tag)) return;
          count += 1;
        });
        item.querySelector('[data-facet-count]').textContent = String(count);
        item.classList.toggle('is-empty', count === 0);
      });
    }

    function applyFilters() {
      syncFacetUI();
      var tokens = normalize(state.q).split(' ').filter(Boolean);
      var visible = [];
      cards.forEach(function (card) {
        if (!matchesQuery(card, tokens)) return;
        if (!matchesExclusions(card, null)) return;
        if (!matchesGroups(card, null, null)) return;
        visible.push(card);
      });
      var ordered = visible.slice().sort(compareCards);
      var visibleSet = new Set(ordered);
      ordered.forEach(function (card) { grid.appendChild(card.el); });
      cards.forEach(function (card) { card.el.hidden = !visibleSet.has(card); });

      resultsCount.textContent = String(ordered.length);
      if (resultsWord) resultsWord.textContent = ordered.length === 1 ? 'result' : 'results';
      grid.hidden = ordered.length === 0;
      emptyState.hidden = ordered.length !== 0;
      updateCounts(tokens);
      updateActiveBar();

      var activeCount = state.tags.size + state.not.size;
      filterBadge.textContent = String(activeCount);
      filterBadge.hidden = activeCount === 0;
      syncURL();
    }

    function removeFilter(tag, kind) {
      if (kind === 'not') state.not.delete(tag);
      else state.tags.delete(tag);
      applyFilters();
    }

    function clearFilters() {
      state.q = '';
      state.tags.clear();
      state.not.clear();
      search.value = '';
      applyFilters();
    }

    function openFilters() {
      filterPanel.classList.add('is-open');
      scrim.classList.add('is-open');
      document.body.classList.add('filters-open');
      openFiltersButton.setAttribute('aria-expanded', 'true');
      if (closeFiltersButton) closeFiltersButton.focus();
    }

    function closeFilters(returnFocus) {
      filterPanel.classList.remove('is-open');
      scrim.classList.remove('is-open');
      document.body.classList.remove('filters-open');
      openFiltersButton.setAttribute('aria-expanded', 'false');
      if (returnFocus) openFiltersButton.focus();
    }

    function focusSearch() {
      var drawer = openFiltersButton && window.getComputedStyle(openFiltersButton).display !== 'none';
      var focus = function () {
        search.focus({ preventScroll: true });
        search.scrollIntoView({
          block: drawer ? 'nearest' : 'center',
          behavior: reduceMotion ? 'auto' : 'smooth'
        });
      };
      if (drawer) {
        if (!filterPanel.classList.contains('is-open')) openFilters();
        // Wait for the off-canvas panel to finish becoming visible.
        window.setTimeout(focus, 300);
      } else {
        window.requestAnimationFrame(focus);
      }
    }

    if (openFiltersButton) openFiltersButton.addEventListener('click', openFilters);
    if (closeFiltersButton) closeFiltersButton.addEventListener('click', function () { closeFilters(true); });
    if (scrim) scrim.addEventListener('click', function () { closeFilters(true); });

    search.addEventListener('input', function () {
      state.q = search.value;
      applyFilters();
    });
    search.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        if (search.value) {
          search.value = '';
          state.q = '';
          applyFilters();
        } else {
          search.blur();
        }
      }
    });

    sortSelect.addEventListener('change', function () {
      state.sort = sortSelect.value;
      applyFilters();
    });

    viewButtons.forEach(function (button) {
      button.addEventListener('click', function () {
        state.view = button.dataset.view === 'list' ? 'list' : 'grid';
        grid.classList.toggle('is-list', state.view === 'list');
        viewButtons.forEach(function (other) {
          other.setAttribute('aria-pressed', String(other === button));
        });
        syncURL();
      });
    });

    facetItems.forEach(function (item) {
      var tag = item.getAttribute('data-facet-item');
      var checkbox = item.querySelector('[data-filter-tag]');
      var notButton = item.querySelector('[data-exclude-tag]');

      checkbox.addEventListener('change', function () {
        if (checkbox.checked) {
          state.tags.add(tag);
          state.not.delete(tag);
        } else {
          state.tags.delete(tag);
        }
        applyFilters();
      });

      notButton.addEventListener('click', function () {
        if (state.not.has(tag)) {
          state.not.delete(tag);
        } else {
          state.not.add(tag);
          state.tags.delete(tag);
        }
        applyFilters();
      });
    });

    activeBar.addEventListener('click', function (event) {
      var remove = event.target.closest('[data-remove-tag]');
      if (remove) {
        removeFilter(remove.dataset.removeTag, remove.dataset.kind);
        return;
      }
      if (event.target.closest('[data-clear-all]')) clearFilters();
    });

    ['clear-filters', 'clear-filters-empty'].forEach(function (id) {
      var button = document.getElementById(id);
      if (button) button.addEventListener('click', clearFilters);
    });

    Array.prototype.slice.call(document.querySelectorAll('.header-search')).forEach(function (link) {
      link.addEventListener('click', function (event) {
        event.preventDefault();
        if (window.location.hash !== '#search') {
          window.history.replaceState(
            window.history.state,
            '',
            window.location.pathname + window.location.search + '#search'
          );
        }
        focusSearch();
      });
    });

    window.addEventListener('hashchange', function () {
      if (window.location.hash === '#search') focusSearch();
    });

    document.addEventListener('keydown', function (event) {
      if (!root.classList.contains('age-ok')) return;
      if (event.key === 'Escape' && filterPanel.classList.contains('is-open')) {
        closeFilters(true);
        return;
      }
      var editing = /^(INPUT|TEXTAREA|SELECT)$/.test((event.target && event.target.tagName) || '') || (event.target && event.target.isContentEditable);
      if (event.key === '/' && !editing && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        focusSearch();
      }
    });

    applyFilters();

    if (window.location.hash === '#search') {
      window.requestAnimationFrame(focusSearch);
    }
  }

  function setupTagAtlas() {
    var input = document.getElementById('tag-search');
    if (!input) return;

    var list = document.getElementById('tag-atlas');
    var groups = Array.prototype.slice.call(document.querySelectorAll('[data-atlas-group]'));
    var rows = Array.prototype.slice.call(document.querySelectorAll('[data-atlas-tag]'));
    var empty = document.getElementById('atlas-empty');
    var status = document.getElementById('atlas-search-status');
    var clear = document.getElementById('tag-search-clear');
    var total = rows.length;
    var totalGroups = groups.length;

    rows.forEach(function (row) { row.dataset.normalized = normalize(row.dataset.search || ''); });

    function applyTagSearch() {
      var tokens = normalize(input.value).split(' ').filter(Boolean);
      var visible = 0;
      groups.forEach(function (group) {
        var groupRows = Array.prototype.slice.call(group.querySelectorAll('[data-atlas-tag]'));
        var groupVisible = 0;
        groupRows.forEach(function (row) {
          var show = tokens.every(function (token) { return row.dataset.normalized.indexOf(token) !== -1; });
          row.hidden = !show;
          if (show) groupVisible += 1;
        });
        group.hidden = groupVisible === 0;
        visible += groupVisible;
      });
      list.hidden = visible === 0;
      empty.hidden = !(tokens.length && visible === 0);
      status.textContent = tokens.length
        ? visible + ' of ' + total + ' tags'
        : total + ' tags across ' + totalGroups + ' groups';
    }

    input.addEventListener('input', applyTagSearch);
    input.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && input.value) {
        input.value = '';
        applyTagSearch();
      }
    });
    if (clear) {
      clear.addEventListener('click', function () {
        input.value = '';
        applyTagSearch();
        input.focus();
      });
    }

    document.addEventListener('keydown', function (event) {
      if (!root.classList.contains('age-ok')) return;
      var editing = /^(INPUT|TEXTAREA|SELECT)$/.test((event.target && event.target.tagName) || '') || (event.target && event.target.isContentEditable);
      if (event.key === '/' && !editing && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        input.focus();
        input.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
      }
    });
  }

  function setupSpoilers() {
    function toggle(spoiler) {
      var revealed = spoiler.classList.toggle('is-revealed');
      spoiler.setAttribute('aria-expanded', revealed ? 'true' : 'false');
      spoiler.setAttribute('title', revealed ? 'Hide spoiler' : 'Reveal spoiler');
    }

    document.addEventListener('click', function (event) {
      var spoiler = event.target && event.target.closest ? event.target.closest('[data-spoiler]') : null;
      if (spoiler) toggle(spoiler);
    });

    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      var spoiler = event.target && event.target.closest ? event.target.closest('[data-spoiler]') : null;
      if (!spoiler) return;
      event.preventDefault();
      toggle(spoiler);
    });
  }

  setupTheme();
  setupAgeGate();
  setupNavDrawer();
  setupArchive();
  setupTagAtlas();
  setupSpoilers();
})();
