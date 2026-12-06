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
  let editing;
  function open(color) {
    editing = color;
    form.querySelector('[data-editor-title]').textContent = color ? 'Edit Color' : 'Add Color';
    form.elements.hex.value = color?.hex || '#1B2A44';
    syncPicker();
    comparison.hidden = !color;
    form.querySelector('[data-original-color]').style.backgroundColor = color?.hex || '';
    updated.style.backgroundColor = color?.hex || '';
    form.querySelector('[type="submit"]').textContent = color ? 'Save Changes' : 'Save Color';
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
      const payload = { operation: editing ? 'edit' : 'custom', id: editing?.id, hex: form.elements.hex.value, name: form.elements.name.value };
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
      onSave(result.color);
    } catch (error) { editorStatus.textContent = error.message; }
    finally { button.disabled = false; }
  });
  return { open };
}

export function startMyColors(bindColorPicker, managementEmptyState, options = {}) {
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
  const detail = root.querySelector('[data-color-detail]');
  const canUseItems = root.dataset.wardrobeAccess === 'true';
  const paletteLabels = { CWL: 'Clear Warm Light', CWM: 'Clear Warm Medium', CWD: 'Clear Warm Deep', CCL: 'Clear Cool Light', CCM: 'Clear Cool Medium', CCD: 'Clear Cool Deep', SWL: 'Soft Warm Light', SWM: 'Soft Warm Medium', SWD: 'Soft Warm Deep', SCL: 'Soft Cool Light', SCM: 'Soft Cool Medium', SCD: 'Soft Cool Deep', LO: 'Light Olive', MO: 'Medium Olive', DO: 'Deep Olive', CWLG: 'Clear Warm Light for Gray Hair', CWMG: 'Clear Warm Medium for Gray Hair', CWDG: 'Clear Warm Deep for Gray Hair', SWLG: 'Soft Warm Light for Gray Hair', SWMG: 'Soft Warm Medium for Gray Hair', SWDG: 'Soft Warm Deep for Gray Hair' };
  const palettes = [...new Set(root.dataset.paletteTags?.split(',') || [])].filter((code) => Object.hasOwn(paletteLabels, code));
  for (const code of palettes) search.elements.palette.add(new Option(paletteLabels[code], code));
  let source = 'saved';
  let selected;
  let usageAvailable = false;
  const paletteCache = new Map();
  let usageByHex = new Map(), usageById = new Map();
  const hexKey = (hex) => String(hex || '').trim().replace(/^#/, '').toUpperCase();
  const itemsFor = (color) => usageByHex.get(hexKey(color.hex)) || [];
  async function readUsage() {
    if (!canUseItems) return;
    try {
      const response = await fetch('/apps/palette-data?action=wardrobes');
      if (!response.ok) return;
      const data = await response.json();
      const items = new Map([...(data.unassignedItems || []), ...(data.wardrobes || []).flatMap((wardrobe) => wardrobe.items)].map((item) => [item.id, item]));
      usageByHex = new Map();
      usageById = new Map();
      for (const item of items.values()) {
        for (const [index, keys] of [
          [usageByHex, item.colors.map((color) => hexKey(color.hex || color.hexCode))],
          [usageById, item.colors.map((color) => color.personalColorId)]
        ]) for (const key of new Set(keys.filter(Boolean))) {
          if (!index.has(key)) index.set(key, []);
          index.get(key).push(item);
        }
      }
      usageAvailable = true;
    } catch { /* The account library remains usable without wardrobe data. */ }
  }
  readUsage().then(() => { if (usageAvailable) load(); });
  const { open } = createPersonalColorEditor(root.querySelector('[data-color-editor]'), bindColorPicker, async (color) => {
    await readUsage();
    if (selected?.id === color.id && detail.open) showDetail(color);
    load();
  });
  function detailButton(label, action, primary = false) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.className = 'ycs-management-button' + (primary ? '' : ' ycs-management-button--secondary');
    button.addEventListener('click', action);
    return button;
  }
  async function deleteColor(color) {
    if (usageById.get(color.id)?.length) { showDetail(color); return; }
    if (!window.confirm('Delete ' + (color.name || color.hex) + ' from My Saved Colors?')) return;
    try {
      await personalColorsApi({}, { operation: 'delete', id: color.id });
      if (detail.open) detail.close();
      await load();
    } catch (error) {
      if (detail.open) detail.querySelector('[data-detail-status]').textContent = error.message;
      else status.textContent = error.message;
    }
  }
  function showDetail(color) {
    selected = color;
    const label = color.name || 'Unnamed color';
    const swatch = document.createElement('div');
    swatch.className = 'ycs-color-detail-swatch';
    swatch.style.backgroundColor = color.hex;
    const rgb = hexKey(color.hex).match(/.{2}/g)?.map((value) => parseInt(value, 16) / 255) || [];
    const luma = rgb.map((value) => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
    swatch.style.color = .2126 * luma[0] + .7152 * luma[1] + .0722 * luma[2] > .179 ? '#111' : '#fff';
    const heading = document.createElement('h2');
    heading.textContent = label;
    const hex = document.createElement('span');
    hex.textContent = color.hex;
    const feedback = document.createElement('p');
    feedback.dataset.detailStatus = '';
    feedback.setAttribute('role', 'status');
    swatch.append(heading, hex, detailButton('View full screen', async () => {
      try { await swatch.requestFullscreen(); }
      catch { feedback.textContent = 'Full-screen viewing is unavailable in this browser.'; }
    }));
    const actions = document.createElement('div');
    actions.className = 'ycs-color-detail-actions';
    if (source === 'saved') {
      actions.append(detailButton('Edit Color', () => open(color)));
      if (!usageById.get(color.id)?.length) actions.append(detailButton('Delete Color', () => deleteColor(color)));
    } else {
      const save = detailButton('Save to My Colors', async () => {
        save.disabled = true;
        try {
          await personalColorsApi({}, { operation: 'palette', hex: color.hex, name: color.name, paletteCode: color.paletteCode, paletteColorId: color.colorId });
          save.textContent = 'Saved to My Colors';
        } catch (error) { feedback.textContent = error.message; save.disabled = false; }
      });
      actions.append(save);
      personalColorsApi({ hex: color.hex }).then((result) => {
        if (result.color) { save.textContent = 'Saved to My Colors'; save.disabled = true; }
      }).catch(() => {});
    }
    if (canUseItems) actions.append(detailButton('+ Create Item in This Color', () => {
      document.dispatchEvent(new CustomEvent('ycs:open-wardrobe-item', { detail: {
        ...color, paletteColorId: color.colorId || color.paletteColorId, personalColorId: source === 'saved' ? color.id : undefined
      } }));
    }, true));
    detail.replaceChildren(detailButton('Back to My Colors', () => detail.close()), swatch, actions, feedback);
    if (color.paletteCode && source === 'saved') {
      const origin = document.createElement('p');
      origin.textContent = 'Originally from ' + (paletteLabels[color.paletteCode] || color.paletteCode);
      detail.append(origin);
    }
    if (usageAvailable) {
      const items = itemsFor(color);
      const title = document.createElement('h3');
      title.textContent = 'Items matching this shade';
      const count = document.createElement('p');
      count.textContent = items.length ? `${items.length} ${items.length === 1 ? 'item' : 'items'} in your collection` : "You haven't added any items in this color yet.";
      const grid = document.createElement('div');
      grid.className = 'ycs-color-detail-items';
      for (const item of items.slice(0, 4)) {
        const label = document.createElement('span');
        label.textContent = item.description + (item.wishlist ? ' (Wish List)' : '');
        const preview = detailButton('', () => document.dispatchEvent(new CustomEvent('ycs:edit-color-wardrobe-item', { detail: item })));
        if (options.renderGarment) preview.innerHTML = options.renderGarment(item, { fitted: true });
        preview.append(label);
        grid.append(preview);
      }
      detail.append(title, count, grid);
      if (items.length > 4) {
        const link = document.createElement('a');
        link.href = '/pages/my-wardrobes?collection=items&' + new URLSearchParams({ color: color.hex });
        link.textContent = 'View all items in this color';
        detail.append(link);
      }
    }
    if (!detail.open) detail.showModal();
  }
  let offset, timer, generation = 0;
  function updateSource() {
    const original = source === 'palette';
    root.querySelector('[data-library-source-copy]').textContent = original
      ? 'Explore your original Your Color Style palettes and discover which colors are already in your wardrobe.'
      : 'Your personal collection of colors. Create, customize and reuse the shades you love.';
    root.querySelector('[data-library-palette]').hidden = !original || palettes.length < 2;
    const single = root.querySelector('[data-library-single-palette]');
    single.hidden = !original || palettes.length !== 1;
    single.textContent = palettes.length === 1 ? paletteLabels[palettes[0]] : '';
    root.querySelector('[data-library-sort]').hidden = original;
    root.querySelector('[data-library-category]').hidden = !original || !palettes.length;
    root.querySelector('[data-no-palettes]').hidden = !original || Boolean(palettes.length);
    for (const button of root.querySelectorAll('[data-library-source]')) {
      const active = button.dataset.librarySource === source;
      button.setAttribute('aria-pressed', String(active));
      button.classList.toggle('ycs-management-button--secondary', !active);
    }
  }
  async function listCurrent(append) {
    const { q, sort, palette, category, usage } = search.elements;
    const filterUsage = (color) => !usage.value || Boolean(itemsFor(color).length) === (usage.value === 'used');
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
        const count = itemsFor(color).length;
        hex.textContent = usageAvailable ? `${count} ${count === 1 ? 'item' : 'items'}` : '';
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'ycs-color-card';
        card.append(chip, label, hex);
        card.addEventListener('click', () => showDetail(color));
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
        for (const action of ['Edit', 'Delete']) {
          const button = document.createElement('button');
          button.textContent = action + ' Color';
          button.className = 'ycs-management-button ycs-management-button--secondary';
          button.setAttribute('aria-label', action + ' ' + label.textContent);
          button.addEventListener('click', async () => {
            menu.open = false;
            if (action === 'Edit') return open(color);
            await deleteColor(color);
          });
          options.append(button);
        }
        results.append(li);
      }
      empty.hidden = source !== 'saved' || Boolean(results.children.length || search.elements.q.value.trim() || search.elements.usage.value);
      search.hidden = !empty.hidden || (source === 'palette' && !palettes.length);
      add.hidden = source !== 'saved' || !empty.hidden;
      root.querySelector('[data-color-count]').textContent = results.children.length +
        (offset ? '+' : '') + (search.elements.q.value.trim() ? ' matching' : ' saved') +
        (results.children.length === 1 && !offset ? ' color' : ' colors');
      status.textContent = results.children.length || !empty.hidden || search.hidden ? '' :
        search.elements.usage.value === 'used' ? 'No used colors match these filters.' :
        search.elements.usage.value === 'unused' ? 'No unused colors match these filters.' : 'No matching colors.';
    } catch (error) {
      if (current === generation) { status.textContent = error.message; search.hidden = false; more.hidden = !append; }
    }
  }
  search.addEventListener('submit', (event) => { event.preventDefault(); load(); });
  search.elements.q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(load, 200); });
  search.addEventListener('change', ({ target }) => {
    if (target.name === 'palette') search.elements.category.value = '';
    if (target.matches('select')) load();
  });
  root.querySelectorAll('[data-library-source]').forEach((button) => button.addEventListener('click', () => {
    if (source === button.dataset.librarySource) return;
    source = button.dataset.librarySource;
    search.elements.q.value = '';
    search.elements.usage.value = '';
    updateSource();
    load();
  }));
  document.addEventListener('ycs:wardrobe-item-added', async () => {
    await readUsage();
    if (selected && detail.open) showDetail(selected);
    load();
  });
  document.addEventListener('click', ({ target }) => {
    results.querySelectorAll('details[open]').forEach((menu) => { if (!menu.contains(target)) menu.open = false; });
  });
  more.addEventListener('click', () => load(true));
  add.addEventListener('click', () => open());
  root.querySelector('[data-first-color]').addEventListener('click', () => open());
  updateSource();
  load();
}
