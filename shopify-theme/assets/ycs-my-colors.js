import { announceColorDeletion, colorHexKey, createColorDeletion, indexColorUsage, takeColorDeletion } from './ycs-color-deletion.js';

export async function personalColorsApi(params, data) {
    const response = await fetch('/apps/palette-data?' + new URLSearchParams({ action: 'personalColors', ...params }), data ? {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
    } : {});
    const result = await response.json();
    if (!response.ok) throw Object.assign(new Error(result.error || 'Could not load My Colors.'), { result });
    return result;
}

export function createPersonalColorEditor(editor, bindColorPicker, onSave) {
  const form = editor.querySelector('form');
  const editorStatus = editor.querySelector('[data-editor-status]');
  const comparison = form.querySelector('[data-editor-comparison]');
  const updated = form.querySelector('[data-updated-color]');
  const syncPicker = bindColorPicker(form.elements.hex, (hex) => { updated.style.backgroundColor = hex; });
  let editing, original;
  function open(color, mode = 'edit') {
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
      const payload = { operation: original ? 'customizePalette' : editing ? 'edit' : 'custom', id: editing?.id, hex: form.elements.hex.value, name: form.elements.name.value,
        ...(original ? { origin: { paletteCode: original.paletteCode, paletteColorId: original.colorId, hex: original.hex, name: original.name } } : {}) };
      let result;
      try { result = await personalColorsApi({}, payload); }
      catch (error) {
        const { usage, currentHex } = error.result || {};
        if (!usage || !currentHex) throw error;
        if (!window.confirm(`Update this color in ${usage} ${usage === 1 ? 'item' : 'items'} and any outfits containing them?${editing.paletteCode ? ' Your original Digital Color Palette will not change.' : ''}`)) {
          editorStatus.textContent = '';
          return;
        }
        result = await personalColorsApi({}, { ...payload, confirmedHex: currentHex });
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
  const paletteLabels = { CWL: 'Clear Warm Light', CWM: 'Clear Warm Medium', CWD: 'Clear Warm Deep', CCL: 'Clear Cool Light', CCM: 'Clear Cool Medium', CCD: 'Clear Cool Deep', SWL: 'Soft Warm Light', SWM: 'Soft Warm Medium', SWD: 'Soft Warm Deep', SCL: 'Soft Cool Light', SCM: 'Soft Cool Medium', SCD: 'Soft Cool Deep', LO: 'Light Olive', MO: 'Medium Olive', DO: 'Deep Olive', CWLG: 'Clear Warm Light for Gray Hair', CWMG: 'Clear Warm Medium for Gray Hair', CWDG: 'Clear Warm Deep for Gray Hair', SWLG: 'Soft Warm Light for Gray Hair', SWMG: 'Soft Warm Medium for Gray Hair', SWDG: 'Soft Warm Deep for Gray Hair' };
  const palettes = [...new Set(root.dataset.paletteTags?.split(',') || [])].filter((code) => Object.hasOwn(paletteLabels, code));
  for (const code of palettes) search.elements.palette.add(new Option(paletteLabels[code], code));
  let source = palettes.length ? 'palette' : 'saved';
  let usageAvailable = false;
  const paletteCache = new Map();
  let usageIndex = { byId: new Map(), byHex: new Map() };
  const itemsFor = (color) => (source === 'saved' ? usageIndex.byId.get(color.id) : usageIndex.byHex.get(colorHexKey(color.hex))) || new Map();
  function paintUsageLabel(label) {
    const count = itemsFor({ id: label.dataset.colorUsageId, hex: label.dataset.colorUsageHex }).size;
    label.hidden = !usageAvailable;
    label.textContent = count ? `${count} ${count === 1 ? 'item' : 'items'}` : source === 'saved' ? 'Unused' : '0 items';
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
  const { open } = createPersonalColorEditor(root.querySelector('[data-color-editor]'), bindColorPicker, () => load());
  const savedViewKey = 'ycs:saved-color-deletion-view';
  function openColor(color) {
    const params = new URLSearchParams({ from: 'my-colors', hex: color.hex, name: color.name || 'Color' });
    if (source === 'saved') {
      params.set('personal', color.id);
      try {
        const { q, sort, usage } = search.elements;
        sessionStorage.setItem(savedViewKey, JSON.stringify({ q: q.value, sort: sort.value, usage: usage.value }));
      } catch { /* Browsing preferences can stay in the current page. */ }
    } else params.set('palette', color.paletteCode);
    location.assign('/pages/color?' + params);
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
    root.querySelector('[data-library-category]').hidden = !original || !palettes.length;
    root.querySelector('[data-no-palettes]').hidden = !original || Boolean(palettes.length);
    for (const button of root.querySelectorAll('[data-library-source]')) {
      const active = button.dataset.librarySource === source;
      button.setAttribute('aria-pressed', String(active));
    }
  }
  async function listCurrent(append) {
    const { q, sort, palette, category, usage } = search.elements;
    const filterUsage = (color) => !usage.value || Boolean(itemsFor(color).size) === (usage.value === 'used');
    if (source === 'palette') {
      const code = palette.value;
      if (!code) return { colors: [] };
      if (!paletteCache.has(code)) {
        const response = await fetch('/apps/palette-data?' + new URLSearchParams({ action: 'accountPalette', palette: code }));
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not open this palette.');
        paletteCache.set(code, data.colors);
      }
      const colors = paletteCache.get(code);
      if (source !== 'palette' || palette.value !== code) return { colors: [] };
      const selectedCategory = category.value;
      const categories = [...new Set(colors.flatMap((color) => color.categories || []))];
      category.replaceChildren(new Option('All Categories', ''), ...categories.map((name) => new Option(name, name)));
      if (categories.includes(selectedCategory)) category.value = selectedCategory;
      const term = q.value.trim().toLocaleLowerCase();
      return { colors: colors.filter((color) => (!category.value || color.categories?.includes(category.value)) &&
        (!term || (color.name + ' ' + color.hex).toLocaleLowerCase().includes(term))).filter(filterUsage)
        .map((color) => ({ ...color, paletteCode: code })) };
    }
    const params = { q: q.value, sort: sort.value };
    const result = await personalColorsApi({ ...params, ...(append && offset ? { offset } : {}) });
    if (usage.value) {
      while (result.offset) {
        const page = await personalColorsApi({ ...params, offset: result.offset });
        result.colors.push(...page.colors);
        result.offset = page.offset;
      }
      result.colors = result.colors.filter(filterUsage);
    }
    return result;
  }
  async function load(append = false) {
    const current = ++generation;
    if (!append) results.replaceChildren();
    more.hidden = true;
    empty.hidden = true;
    status.textContent = 'Loading colors...';
    try {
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
        hex.dataset.colorUsageHex = color.hex;
        hex.dataset.colorUsageId = color.id || '';
        paintUsageLabel(hex);
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'ycs-color-card';
        card.append(chip, label, hex);
        card.addEventListener('click', () => openColor(color));
        const menu = document.createElement('details');
        menu.className = 'ycs-color-card-menu';
        const trigger = document.createElement('summary');
        trigger.textContent = '⋯';
        trigger.setAttribute('aria-label', 'Manage ' + label.textContent + ' ' + color.hex);
        const options = document.createElement('div');
        menu.append(trigger, options);
        menu.addEventListener('keydown', (event) => {
          if (event.key === 'Escape' && menu.open) { menu.open = false; trigger.focus(); }
        });
        li.append(card);
        if (source === 'saved') li.append(menu);
        if (source === 'saved') for (const [label, action, destructive] of [
          ['Edit Color', open, false], ['Delete Color', deletion.open, true]
        ]) {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = label;
          button.classList.toggle('ycs-color-menu-danger', destructive);
          button.addEventListener('click', () => {
            menu.open = false;
            trigger.focus();
            action(color);
          });
          options.append(button);
        }
        results.append(li);
      }
      empty.hidden = source !== 'saved' || Boolean(results.children.length || search.elements.q.value.trim() || search.elements.usage.value);
      search.hidden = !empty.hidden || (source === 'palette' && !palettes.length);
      add.hidden = source !== 'saved' || !empty.hidden;
      if (source === 'saved' && !search.elements.q.value.trim() && !search.elements.usage.value) {
        savedTotal = offset ? `${results.children.length}+` : results.children.length;
      }
      updateHeading();
      status.textContent = results.children.length || !empty.hidden || search.hidden ? '' :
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
    updateSource();
    load();
  }));
  document.addEventListener('click', ({ target }) => {
    results.querySelectorAll('details[open]').forEach((menu) => { if (!menu.contains(target)) menu.open = false; });
  });
  more.addEventListener('click', () => load(true));
  add.addEventListener('click', () => open());
  root.querySelector('[data-first-color]').addEventListener('click', () => open());
  async function refreshAfterDeletion() {
    await load();
    try {
      let cursor, count = 0;
      do {
        const page = await personalColorsApi(cursor ? { offset: cursor } : {});
        count += page.colors.length;
        cursor = page.offset;
      } while (cursor);
      savedTotal = count;
      updateHeading();
    } catch { /* The collection has already been refreshed. */ }
  }
  function receiveDeletion() {
    const color = takeColorDeletion();
    if (!color) return false;
    source = 'saved';
    try {
      const savedView = JSON.parse(sessionStorage.getItem(savedViewKey) || 'null');
      sessionStorage.removeItem(savedViewKey);
      if (savedView) for (const field of ['q', 'sort', 'usage']) search.elements[field].value = savedView[field];
    } catch { /* Keep current controls if storage is unavailable. */ }
    updateSource();
    announceColorDeletion(color);
    usageReady.then(refreshAfterDeletion);
    return true;
  }
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    usageReady = readUsage();
    if (!receiveDeletion()) usageReady.then(() => {
      if (search.elements.usage.value) load();
      else results.querySelectorAll('[data-color-usage-hex]').forEach(paintUsageLabel);
    });
  });
  updateSource();
  (async () => {
    if (!receiveDeletion()) await load();
    await usageReady;
    if (usageAvailable) {
      root.querySelector('[data-library-usage]').hidden = false;
      results.querySelectorAll('[data-color-usage-hex]').forEach(paintUsageLabel);
    }
  })();
}
