import { announceColorDeletion, colorTrashIcon, createColorDeletion, takeColorDeletion } from './ycs-color-deletion.js';
import { colorUsageItems, colorViewerParams, combinedColorCollection, filterSavedColors, indexColorUsage, paletteLabels } from './ycs-color-identity.js';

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

export function startMyColors(bindColorPicker, managementEmptyState, renderGarment) {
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
  let source = palettes.length ? 'palette' : 'saved';
  let usageAvailable = false;
  const paletteCache = new Map();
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
      usageIndex = indexColorUsage(await response.json());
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
    if (color.kind !== 'palette') {
      try {
        const { q, sort, usage, colorSource } = search.elements;
        sessionStorage.setItem(savedViewKey, JSON.stringify({ q: q.value, sort: sort.value, usage: usage.value, colorSource: colorSource.value }));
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
    heading.textContent = source === 'palette' ? paletteLabels[code] || 'My Digital Palettes' : 'My Saved Colors';
    const count = source === 'palette' ? paletteCache.get(code)?.length : savedTotal;
    total.textContent = count === undefined ? '' : source === 'palette'
      ? `${count} ${count === 1 ? 'color' : 'colors'} · Your Color Style Digital Color Palette`
      : `${count} saved ${count === 1 ? 'color' : 'colors'}`;
  }
  function updateSource() {
    const original = source === 'palette';
    updateHeading();
    root.querySelector('[data-library-palette]').hidden = !original || palettes.length < 2;
    add.hidden = original;
    root.querySelector('[data-library-sort]').hidden = original;
    root.querySelector('[data-library-color-source]').hidden = original;
    root.querySelector('[data-library-description]').hidden = original;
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
  async function listCurrent(append) {
    const { q, sort, palette, category, usage, colorSource } = search.elements;
    const filterUsage = (color) => !usage.value || Boolean(itemsFor(color).size) === (usage.value === 'used');
    if (source === 'palette') {
      const code = palette.value;
      if (!code) return { colors: [] };
      const colors = await loadPalette(code);
      if (source !== 'palette' || palette.value !== code) return { colors: [] };
      const selectedCategory = category.value;
      const categories = [...new Set(colors.flatMap((color) => color.categories || []))];
      category.replaceChildren(new Option('All Categories', ''), ...categories.map((name) => new Option(name, name)));
      if (categories.includes(selectedCategory)) category.value = selectedCategory;
      const term = q.value.trim().toLocaleLowerCase();
      return { colors: colors.filter((color) => (!category.value || color.categories?.includes(category.value)) &&
        (!term || (color.name + ' ' + color.hex).toLocaleLowerCase().includes(term)))
        .map((color) => ({ ...color, paletteCode: code, kind: 'palette' })).filter(filterUsage) };
    }
    const saved = await (savedRequest ||= readSaved().catch((error) => { savedRequest = null; throw error; }));
    const owned = await Promise.allSettled(palettes.filter((code) => usageIndex.paletteCodes.has(code))
      .map(async (code) => [code, await loadPalette(code)]));
    const complete = (!canUseItems || usageAvailable) && owned.every(({ status }) => status === 'fulfilled');
    const combined = combinedColorCollection(saved, owned.filter(({ status }) => status === 'fulfilled').map(({ value }) => value), usageIndex);
    const filtered = filterSavedColors(combined, { q: q.value, sort: sort.value, usage: usage.value, source: colorSource.value }, usageIndex);
    const start = append ? offset : 0;
    return { colors: filtered.slice(start, start + 48), offset: filtered.length > start + 48 ? start + 48 : undefined,
      total: complete ? combined.length : undefined, partial: !complete };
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
      root.querySelector('[data-library-usage]').hidden = !usageAvailable;
      const result = await listCurrent(append);
      if (current !== generation) return;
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
        label.className = 'ycs-color-card__name';
        label.textContent = color.name || 'Unnamed color';
        const hex = document.createElement('small');
        hex.dataset.colorUsagePaletteId = color.colorId || '';
        hex.dataset.colorKind = color.kind;
        const colorSourceLabel = document.createElement('small');
        colorSourceLabel.textContent = color.kind === 'palette' ? paletteLabels[color.paletteCode]
          : color.kind === 'custom' ? 'Custom Color' : 'Saved Color';
        hex.dataset.colorUsageId = color.id || '';
        paintUsageLabel(hex);
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'ycs-color-card';
        card.append(chip, label, colorSourceLabel, hex);
        card.addEventListener('click', () => openColor(color));
        li.append(card);
        if (source === 'saved') {
          const actions = document.createElement('div');
          actions.className = 'ycs-library-actions ycs-color-card-actions';
          if (color.kind !== 'palette') for (const [text, action, destructive] of [
            ['Edit Color', open, false], ['Delete Color', deletion.open, true]
          ]) {
            const control = document.createElement('button');
            control.type = 'button';
            control.setAttribute('aria-label', text + ': ' + label.textContent);
            control.title = text;
            control.innerHTML = destructive ? colorTrashIcon : '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m16 3 5 5L9 20l-6 1 1-6L16 3Zm-3 3 5 5"/></svg>Edit';
            control.classList.toggle('ycs-color-menu-danger', destructive);
            control.addEventListener('click', () => action(color));
            actions.append(control);
          }
          li.append(actions);
        }
        results.append(li);
      }
      empty.hidden = source !== 'saved' || Boolean(result.partial || result.total || results.children.length || search.elements.q.value.trim() || search.elements.usage.value || search.elements.colorSource.value);
      search.hidden = !empty.hidden || (source === 'palette' && !palettes.length);
      add.hidden = source !== 'saved' || !empty.hidden;
      if (source === 'saved') savedTotal = result.total;
      updateHeading();
      status.textContent = result.partial ? 'Some palette colors could not be loaded. Try again shortly.' : results.children.length || !empty.hidden || search.hidden ? '' :
        search.elements.usage.value === 'used' ? 'No used colors match these filters.' :
        search.elements.usage.value === 'unused' ? 'No unused colors match these filters.' : 'No matching colors.';
    } catch (error) {
      if (current === generation) { status.textContent = error.message; search.hidden = false; more.hidden = !append; }
    }
  }
  search.addEventListener('submit', (event) => { event.preventDefault(); load(); });
  search.elements.q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(load, 200); });
  root.addEventListener('change', ({ target }) => {
    if (!target.matches('select') || target.form !== search) return;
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
    search.elements.colorSource.value = '';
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
    source = 'saved';
    try {
      const savedView = JSON.parse(sessionStorage.getItem(savedViewKey) || 'null');
      sessionStorage.removeItem(savedViewKey);
      if (savedView) for (const field of ['q', 'sort', 'usage', 'colorSource']) search.elements[field].value = savedView[field] || (field === 'sort' ? 'recent' : '');
    } catch { /* Keep current controls if storage is unavailable. */ }
    updateSource();
    announceColorDeletion(color);
    usageReady.then(refreshAfterDeletion);
    return true;
  }
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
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
      root.querySelector('[data-library-usage]').hidden = false;
      results.querySelectorAll('[data-color-usage-id]').forEach(paintUsageLabel);
    }
  })();
}
