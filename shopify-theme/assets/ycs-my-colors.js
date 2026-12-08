import { announceColorDeletion, createColorDeletion, takeColorDeletion } from './ycs-color-deletion.js';
import { colorUsageItems, colorViewerParams, isIntentionalColor, filterSavedColors, indexColorUsage, paletteLabels } from './ycs-color-identity.js';
import { UNASSIGNED_WARDROBE, deriveWardrobeColors, readWardrobeColorScope, wardrobeColorScopeParams, wardrobeColorViewerParams } from './ycs-wardrobe-color-scope.js?v=2';

const favoritesCategory = '__favorites__';
const favoriteKey = (hex) => String(hex || '').replace(/^#/, '').toUpperCase();
const favoriteHeart = '<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path d="M12 20.2c-.2 0-.4-.1-.6-.2C10.1 19 4 14.7 4 9.6 4 6.9 5.9 5 8.5 5c1.5 0 2.8.7 3.5 1.8C12.7 5.7 14 5 15.5 5 18.1 5 20 6.9 20 9.6c0 5.1-6.1 9.4-7.4 10.4-.2.1-.4.2-.6.2z"/></svg>';

export function filterPaletteColors(colors, category, query, favorites) {
  const term = query.trim().toLocaleLowerCase();
  return colors.filter((color) =>
    (category === favoritesCategory ? favorites?.has(favoriteKey(color.hex)) : !category || color.categories?.includes(category)) &&
    (!term || (color.name + ' ' + color.hex).toLocaleLowerCase().includes(term)));
}

export async function personalColorsApi(params, data) {
    const response = await fetch('/apps/palette-data?' + new URLSearchParams({ action: 'personalColors', ...params }), data ? {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
    } : {});
    const result = await response.json();
    if (!response.ok) throw Object.assign(new Error(result.error || 'Could not load My Colors.'), { result });
    return result;
}

export function readColorEditRevision() {
  try { return sessionStorage.getItem('ycs:color-edit-revision'); } catch { return null; }
}

export function createPersonalColorEditor(editor, bindColorPicker, onSave) {
  const form = editor.querySelector('form');
  const editorStatus = editor.querySelector('[data-editor-status]');
  const comparison = form.querySelector('[data-editor-comparison]');
  const updated = form.querySelector('[data-updated-color]');
  const syncPicker = bindColorPicker(form.elements.hex, (hex) => { updated.style.backgroundColor = hex; });
  let editing, original, requestId;
  function open(color, mode = 'edit') {
    requestId = crypto.randomUUID();
    original = mode === 'customize' ? color : null;
    editing = original ? null : color;
    form.querySelector('[data-editor-title]').textContent = original ? 'Customize This Color' : color ? 'Edit Color' : 'Add Color';
    form.elements.hex.value = color?.hex || '#1B2A44';
    syncPicker();
    comparison.hidden = !color;
    form.querySelector('[data-original-color]').style.backgroundColor = color?.hex || '';
    updated.style.backgroundColor = color?.hex || '';
    form.querySelector('[type="submit"]').textContent = original ? 'Save as New Color' : color ? 'Save Changes' : 'Save Color';
    form.elements.name.value = color?.name || '';
    editorStatus.textContent = '';
    editor.showModal();
  }
  editor.querySelector('[data-cancel-color]').addEventListener('click', () => editor.close());
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = event.submitter;
    if (button.disabled) return;
    button.disabled = true;
    editorStatus.textContent = 'Saving color...';
    try {
      const payload = { operation: original ? 'customizePalette' : editing ? 'edit' : 'createColor', requestId, id: editing?.id, hex: form.elements.hex.value, name: form.elements.name.value,
        ...(original ? { origin: { paletteCode: original.paletteCode, paletteColorId: original.colorId, hex: original.hex, name: original.name } } : {}) };
      let result;
      try { result = await personalColorsApi({}, payload); }
      catch (error) {
        const { usage, currentHex, currentVersion } = error.result || {};
        if (!usage || !currentHex) throw error;
        if (!window.confirm(`Update this color in ${usage} ${usage === 1 ? 'item' : 'items'} and any outfits containing them?${editing.paletteCode ? ' Your original Digital Color Palette will not change.' : ''}`)) {
          editorStatus.textContent = '';
          return;
        }
        result = await personalColorsApi({}, { ...payload, confirmedHex: currentHex, confirmedUsage: usage, confirmedVersion: currentVersion });
      }
      if (editing) {
        try { sessionStorage.setItem('ycs:color-edit-revision', crypto.randomUUID()); } catch { /* Optional cache invalidation. */ }
      }
      editor.close();
      onSave(result.color, { original });
    } catch (error) { editorStatus.textContent = error.message; }
    finally { button.disabled = false; }
  });
  return { open };
}

export function startMyColors(bindColorPicker, managementEmptyState, renderGarment, cardActionFooter) {
  const root = document.querySelector('[data-my-colors]');
  const search = root?.querySelector('[data-color-search]');
  if (!search) return;
  const status = root.querySelector('[data-color-status]');
  const results = root.querySelector('[data-color-results]');
  const more = root.querySelector('[data-more-colors]');
  const empty = root.querySelector('[data-empty-colors]');
  empty.innerHTML = managementEmptyState({
    title: 'Collect the colors you love',
    description: "Create and save your favorite shades so they're always available when you're building your wardrobe.",
    action: '<button type="button" class="ycs-management-button" data-first-color><span aria-hidden="true">+</span> Create Your First Color</button>',
    reassurance: 'Your colors are yours to keep and reuse.',
    artwork: '<div class="ycs-management-example-colors">' +
      ['#F1E5D1', '#C88B61', '#904957', '#5C6B49', '#287478', '#42628A', '#B6ADC9', '#492D38']
        .map((hex) => '<span style="background:' + hex + '"></span>').join('') + '</div>'
  });
  const add = root.querySelector('[data-add-color]');
  const canUseItems = root.dataset.wardrobeAccess === 'true';
  const palettes = [...new Set(root.dataset.paletteTags?.split(',') || [])].filter((code) => Object.hasOwn(paletteLabels, code));
  for (const code of palettes) search.elements.palette.add(new Option(paletteLabels[code], code));
  const canBrowseWardrobe = canUseItems && Boolean(root.querySelector('[data-library-source="wardrobe"]'));
  const params = new URLSearchParams(location.search);
  const requestedPalette = params.get('palette');
  if (palettes.includes(requestedPalette)) search.elements.palette.value = requestedPalette;
  const initialTab = params.get('colorTab');
  let source = ['palette', 'saved'].includes(initialTab) ? initialTab : canBrowseWardrobe ? 'wardrobe' : palettes.length ? 'palette' : 'saved';
  const scope = { ...readWardrobeColorScope(params), ownership: 'all' };
  const summary = root.querySelector('[data-wardrobe-color-summary]');
  const wardrobeEmpty = root.querySelector('[data-wardrobe-color-empty]');
  let wardrobeData;
  if (source === 'wardrobe') {
    search.elements.wcSort.value = params.get('wcSort') === 'name' ? 'name' : 'used';
    search.elements.q.value = params.get('wcSearch') || '';
  }
  let usageAvailable = false;
  const paletteCache = new Map();
  const favoriteCache = new Map();
  function favoriteUrl(code) {
    return '/apps/palette-data?' + new URLSearchParams({ action: 'accountPaletteFavorites', palette: code });
  }
  async function readFavorites(code) {
    if (!favoriteCache.has(code)) {
      const response = await fetch(favoriteUrl(code));
      if (!response.ok) return null;
      const data = await response.json();
      favoriteCache.set(code, new Set((data.favorites || []).map(favoriteKey)));
    }
    return favoriteCache.get(code);
  }
  let usageIndex = indexColorUsage({});
  const itemsFor = (color) => colorUsageItems(color, usageIndex) || new Map();
  function paintUsageLabel(label) {
    const count = itemsFor({ id: label.dataset.colorUsageId, colorId: label.dataset.colorUsagePaletteId, kind: label.dataset.colorKind }).size;
    label.hidden = !usageAvailable;
    label.textContent = count ? `${count} ${count === 1 ? 'item' : 'items'}` : 'Unused';
  }
  async function readUsage() {
    if (!canUseItems) return;
    try {
      const response = await fetch('/apps/palette-data?action=wardrobes');
      if (!response.ok) return;
      wardrobeData = await response.json();
      usageIndex = indexColorUsage(wardrobeData);
      if (canBrowseWardrobe) {
        const menu = search.elements.wcWardrobe;
        menu.replaceChildren(new Option('All Wardrobes & Items', ''), ...(wardrobeData.wardrobes || []).map(({ id, name }) => new Option(name, id)), new Option('Unassigned Items', UNASSIGNED_WARDROBE));
        if (scope.wardrobeId && ![...menu.options].some(({ value }) => value === scope.wardrobeId)) {
          menu.add(new Option('Selected wardrobe', scope.wardrobeId));
        }
        menu.value = scope.wardrobeId;
      }
      usageAvailable = true;
    } catch { /* The account library remains usable without wardrobe data. */ }
  }
  let usageReady = readUsage();
  let savedRequest;
  const { open } = createPersonalColorEditor(root.querySelector('[data-color-editor]'), bindColorPicker, () => {
    savedRequest = null;
    load();
  });
  const savedViewKey = 'ycs:saved-color-deletion-view';
  function openColor(color) {
    if (source === 'wardrobe') {
      const shade = color.kind === 'palette' && !palettes.includes(color.paletteCode)
        ? { ...color, kind: 'snapshot' } : color;
      location.assign('/pages/color?' + wardrobeColorViewerParams(shade, scope));
      return;
    }
    if (color.kind !== 'palette') {
      try {
        const { q, sort, usage } = search.elements;
        sessionStorage.setItem(savedViewKey, JSON.stringify({ q: q.value, sort: sort.value, usage: usage.value }));
      } catch { /* Browsing preferences can stay in the current page. */ }
    }
    location.assign('/pages/color?' + colorViewerParams(color));
  }
  const deletion = createColorDeletion({ api: personalColorsApi, renderGarment,
    getItems: async (color) => (await usageReady, usageIndex.byId.get(color.id)?.values()),
    onDeleted: (color) => { announceColorDeletion(color); refreshAfterDeletion(); }
  });
  let offset, timer, savedTotal, generation = 0;
  const heading = root.querySelector('[data-library-heading]');
  const total = root.querySelector('[data-library-total]');
  function updateHeading() {
    const code = search.elements.palette.value;
    heading.hidden = source === 'saved';
    heading.textContent = source === 'wardrobe' ? 'Wardrobe Colors' : source === 'palette' ? paletteLabels[code] || 'My Digital Palettes' : '';
    const count = source === 'palette' ? paletteCache.get(code)?.length : savedTotal;
    total.textContent = source === 'wardrobe' || count === undefined ? '' : source === 'palette'
      ? `${count} ${count === 1 ? 'color' : 'colors'} · Your Color Style Digital Color Palette`
      : `${count} saved ${count === 1 ? 'color' : 'colors'}`;
  }
  function updateSource() {
    root.dataset.libraryView = source;
    const original = source === 'palette';
    const wardrobe = source === 'wardrobe';
    updateHeading();
    root.querySelector('[data-library-palette]').hidden = !original || palettes.length < 2;
    add.hidden = source !== 'saved';
    root.querySelector('[data-library-sort]').hidden = source !== 'saved';
    const description = root.querySelector('[data-library-description]');
    description.hidden = original;
    description.textContent = wardrobe ? 'Discover the colors that make up your wardrobe.' : 'Create, customize and collect the colors you love.';
    if (summary) summary.hidden = true;
    if (wardrobeEmpty) wardrobeEmpty.hidden = true;
    for (const control of root.querySelectorAll('[data-wardrobe-color-control]')) control.hidden = !wardrobe;
    root.querySelector('[data-library-category]').hidden = !original || !palettes.length;
    root.querySelector('[data-no-palettes]').hidden = !original || Boolean(palettes.length);
    for (const button of root.querySelectorAll('[data-library-source]')) {
      const active = button.dataset.librarySource === source;
      button.setAttribute('aria-pressed', String(active));
    }
  }
  async function loadPalette(code) {
    if (!paletteCache.has(code)) {
      const response = await fetch('/apps/palette-data?' + new URLSearchParams({ action: 'accountPalette', palette: code }));
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not open this palette.');
      paletteCache.set(code, data.colors);
    }
    return paletteCache.get(code);
  }
  async function readSaved() {
    let offset;
    const colors = [];
    do {
      const page = await personalColorsApi(offset ? { offset } : {});
      colors.push(...page.colors);
      offset = page.offset;
    } while (offset);
    return colors;
  }
  function saveWardrobeView() {
    if (!canBrowseWardrobe) return;
    const next = new URL(location.href);
    next.searchParams.set('colorTab', source);
    if (source === 'wardrobe') {
      for (const [key, value] of Object.entries(wardrobeColorScopeParams(scope))) next.searchParams.set(key, value);
      next.searchParams.set('wcSort', search.elements.wcSort.value);
      if (search.elements.q.value) next.searchParams.set('wcSearch', search.elements.q.value);
      else next.searchParams.delete('wcSearch');
    }
    history.replaceState(history.state, '', next);
  }

  function paintWardrobeSummary(palette) {
    const title = document.createElement('h3');
    title.textContent = palette.name ? palette.name + ' Color Palette' : 'Your Complete Color Palette';
    const caption = document.createElement('p');
    const count = palette.shades.length;
    caption.textContent = `${count} distinct ${count === 1 ? 'color' : 'colors'} · Distribution by items using each color`;
    const scroll = document.createElement('div');
    scroll.className = 'ycs-wardrobe-palette-scroll';
    const bar = document.createElement('div');
    bar.className = 'ycs-wardrobe-palette-bar';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Wardrobe color distribution');
    bar.style.setProperty('--bar-min', `max(100%, ${Math.min(2400, palette.totalAssociations * 3)}px)`);
    for (const color of palette.shades) {
      const segment = document.createElement('button');
      segment.type = 'button';
      const n = color.associated.size;
      segment.title = `${color.name}: ${n} ${n === 1 ? 'item' : 'items'}`;
      segment.setAttribute('aria-label', segment.title);
      segment.style.flex = `${n} 1 0`;
      segment.style.backgroundColor = color.hex;
      segment.addEventListener('click', () => openColor(color));
      bar.append(segment);
    }
    scroll.append(bar);
    summary.replaceChildren(title, caption, scroll);
    summary.hidden = !count;
  }

  async function listCurrent(append) {
    const { q, sort, palette, category, usage } = search.elements;
    if (source === 'wardrobe') {
      if (!wardrobeData) throw new Error('Could not load your wardrobe colors.');
      const overview = deriveWardrobeColors(wardrobeData, scope);
      const query = q.value.trim().toLocaleLowerCase();
      const byName = (a, b) => a.name.localeCompare(b.name);
      overview.shades.sort((a, b) => b.associated.size - a.associated.size || byName(a, b));
      const colors = overview.shades.filter(({ name }) => !query || name.toLocaleLowerCase().includes(query));
      if (search.elements.wcSort.value === 'name') colors.sort(byName);
      return { colors, overview, query };
    }
    if (source === 'palette') {
      const code = palette.value;
      if (!code) return { colors: [] };
      const [colors, favorites] = await Promise.all([loadPalette(code), readFavorites(code).catch(() => null)]);
      if (source !== 'palette' || palette.value !== code) return { colors: [] };
      const selectedCategory = category.value;
      const categories = [...new Set(colors.flatMap((color) => color.categories || []))];
      category.replaceChildren(new Option('All Categories', ''), new Option('Favorites', favoritesCategory),
        ...categories.filter(name => name !== 'Favorites').map((name) => new Option(name, name)));
      if (selectedCategory === favoritesCategory || categories.includes(selectedCategory)) category.value = selectedCategory;
      return { colors: filterPaletteColors(colors, category.value, q.value, favorites)
        .map((color) => ({ ...color, paletteCode: code, kind: 'palette' })), favorites,
        favoriteMessage: !favorites ? 'Favorites could not be loaded. Reload to try again.'
          : category.value === favoritesCategory ? 'No favorite colors match.' : '' };
    }
    const saved = await (savedRequest ||= readSaved().catch((error) => { savedRequest = null; throw error; }));
    const collection = saved.map((color) => ({ ...color, kind: isIntentionalColor(color) ? 'custom' : 'saved' }));
    const filtered = filterSavedColors(collection, { q: q.value, sort: sort.value, usage: usageAvailable ? usage.value : '' }, usageIndex);
    const start = append ? offset : 0;
    return { colors: filtered.slice(start, start + 48), offset: filtered.length > start + 48 ? start + 48 : undefined,
      total: collection.length };
  }
  async function load(append = false) {
    const current = ++generation;
    if (!append) results.replaceChildren();
    more.hidden = true;
    empty.hidden = true;
    status.textContent = 'Loading colors...';
    try {
      await usageReady;
      if (current !== generation) return;
      root.querySelector('[data-library-usage]').hidden = !usageAvailable || source !== 'saved';
      const result = await listCurrent(append);
      if (current !== generation) return;
      if (result.overview) {
        paintWardrobeSummary(result.overview);
        wardrobeEmpty.hidden = Boolean(result.colors.length);
        if (!result.colors.length) {
          const noItems = !scope.wardrobeId && !result.overview.items.length;
          wardrobeEmpty.innerHTML = managementEmptyState(result.query && result.overview.shades.length
            ? { title: 'No colors match your search', description: 'Try a different color name.' }
            : { title: noItems ? 'Your wardrobe palette starts here' : 'No colors for this selection',
              description: noItems ? 'Your wardrobe colors will appear as you add clothing.' : 'Try another wardrobe or add an item.',
              action: '<a class="ycs-management-button" href="/pages/my-wardrobes?collection=items">Add Item</a>' });
        }
      }
      offset = result.offset;
      more.hidden = !offset;
      for (const color of result.colors) {
        const li = document.createElement('li');
        li.className = 'ycs-management-card';
        const chip = document.createElement('span');
        chip.className = 'ycs-color-card__swatch';
        chip.style.backgroundColor = color.hex;
        chip.setAttribute('aria-hidden', 'true');
        const label = document.createElement('span');
        label.className = 'ycs-management-card-title';
        label.textContent = color.name || 'Unnamed color';
        const hex = document.createElement('small');
        hex.className = 'ycs-management-card-meta';
        hex.dataset.colorUsagePaletteId = color.colorId || '';
        hex.dataset.colorKind = color.kind;
        const colorSourceLabel = document.createElement('small');
        colorSourceLabel.className = 'ycs-management-card-meta';
        colorSourceLabel.hidden = source === 'palette';
        colorSourceLabel.textContent = color.kind === 'palette' ? paletteLabels[color.paletteCode]
          : color.kind === 'custom' ? 'Custom Color' : 'Saved Color';
        if (source === 'wardrobe' && color.kind === 'snapshot') colorSourceLabel.textContent = 'Item Color';
        hex.dataset.colorUsageId = color.id || '';
        if (source === 'wardrobe') {
          hex.removeAttribute('data-color-usage-id');
          const n = color.associated.size;
          hex.textContent = `${n} ${n === 1 ? 'item' : 'items'}`;
        } else paintUsageLabel(hex);
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'ycs-color-card';
        card.append(chip, label);
        if (source !== 'palette') card.append(colorSourceLabel, hex);
        card.addEventListener('click', () => openColor(color));
        li.append(card);
        if (source === 'palette') {
          const heart = document.createElement('button');
          heart.type = 'button';
          heart.className = 'ycs-color-card__favorite';
          heart.innerHTML = favoriteHeart;
          const key = favoriteKey(color.hex);
          function paintFavorite(active) {
            heart.setAttribute('aria-pressed', String(active));
            heart.setAttribute('aria-label', active ? 'Remove ' + label.textContent + ' from favorites' : 'Add ' + label.textContent + ' to favorites');
          }
          paintFavorite(Boolean(result.favorites?.has(key)));
          heart.disabled = !result.favorites || !color.colorId;
          heart.addEventListener('click', async () => {
            heart.disabled = true;
            try {
              const response = await fetch(favoriteUrl(color.paletteCode), {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ colorId: color.colorId })
              });
              const data = await response.json();
              if (!response.ok || !data.success) throw Error(data.error || 'Could not update this favorite.');
              const favorites = favoriteCache.get(color.paletteCode);
              if (data.isFavorite) favorites?.add(key);
              else favorites?.delete(key);
              if (source === 'palette' && search.elements.palette.value === color.paletteCode &&
                  (search.elements.category.value === favoritesCategory || !heart.isConnected)) load();
              else paintFavorite(data.isFavorite);
            } catch (error) { status.textContent = error.message; }
            finally { heart.disabled = false; }
          });
          li.append(heart);
        }
        if (source === 'saved') {
          li.insertAdjacentHTML('beforeend', cardActionFooter({ name: label.textContent, visible: color.kind !== 'palette' }));
          li.querySelector('[data-card-edit]')?.addEventListener('click', () => open(color));
          li.querySelector('[data-card-delete]')?.addEventListener('click', () => deletion.open(color));
        }
        results.append(li);
      }
      empty.hidden = source !== 'saved' || Boolean(result.total || results.children.length || search.elements.q.value.trim() || search.elements.usage.value);
      search.hidden = !empty.hidden || (source === 'palette' && !palettes.length);
      add.hidden = source !== 'saved' || !empty.hidden;
      if (source === 'saved') savedTotal = result.total;
      updateHeading();
      status.textContent = result.overview ? '' : source === 'palette' && (!result.favorites || !results.children.length) && result.favoriteMessage ? result.favoriteMessage :
        results.children.length || !empty.hidden || search.hidden ? '' :
        search.elements.usage.value === 'used' ? 'No used colors match these filters.' :
        search.elements.usage.value === 'unused' ? 'No unused colors match these filters.' : 'No matching colors.';
    } catch (error) {
      if (current === generation) { status.textContent = error.message; search.hidden = false; more.hidden = !append; }
    }
  }
  search.addEventListener('submit', (event) => { event.preventDefault(); saveWardrobeView(); load(); });
  search.elements.q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { saveWardrobeView(); load(); }, 200); });
  root.addEventListener('change', ({ target }) => {
    if (!target.matches('select') || target.form !== search) return;
    if (target.name === 'wcWardrobe') scope.wardrobeId = target.value;
    if (source === 'wardrobe') {
      saveWardrobeView();
      load();
      return;
    }
    if (target.name === 'palette') {
      search.elements.category.value = '';
      updateHeading();
    }
    load();
  });
  root.querySelectorAll('[data-library-source]').forEach((button) => button.addEventListener('click', () => {
    if (source === button.dataset.librarySource) return;
    source = button.dataset.librarySource;
    search.elements.q.value = '';
    search.elements.usage.value = '';
    saveWardrobeView();
    updateSource();
    load();
  }));
  more.addEventListener('click', () => load(true));
  add.addEventListener('click', () => open());
  root.querySelector('[data-first-color]').addEventListener('click', () => open());
  function refreshAfterDeletion() {
    savedRequest = null;
    return load();
  }
  function receiveDeletion() {
    const color = takeColorDeletion();
    if (!color) return false;
    if (source === 'wardrobe') {
      announceColorDeletion(color);
      usageReady.then(refreshAfterDeletion);
      return true;
    }
    source = 'saved';
    try {
      const savedView = JSON.parse(sessionStorage.getItem(savedViewKey) || 'null');
      sessionStorage.removeItem(savedViewKey);
      if (savedView) for (const field of ['q', 'sort', 'usage']) search.elements[field].value = savedView[field] || (field === 'sort' ? 'recent' : '');
    } catch { /* Keep current controls if storage is unavailable. */ }
    updateSource();
    announceColorDeletion(color);
    usageReady.then(refreshAfterDeletion);
    return true;
  }
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    favoriteCache.clear();
    usageReady = readUsage();
    if (!receiveDeletion()) {
      savedRequest = null;
      load();
    }
  });
  updateSource();
  (async () => {
    if (!receiveDeletion()) await load();
    await usageReady;
    if (usageAvailable) {
      root.querySelector('[data-library-usage]').hidden = source !== 'saved';
      results.querySelectorAll('[data-color-usage-id]').forEach(paintUsageLabel);
    }
  })();
}
