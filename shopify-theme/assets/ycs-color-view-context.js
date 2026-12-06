export function startColorViewContext(page, { renderGarment, garmentCardContent, createPersonalColorEditor, personalColorsApi, bindColorPicker }) {
  const params = new URLSearchParams(location.search);
  const personal = params.get('personal');
  const fromColors = params.get('from') === 'my-colors';
  const palette = params.get('palette');
  if (!personal && !fromColors && !palette) return;
  page.dataset.viewerContext = 'account';
  const panel = page.querySelector('[data-viewer-context]');
  const controls = page.querySelector('[data-viewer-context-actions]');
  const overflow = page.querySelector('[data-viewer-overflow]');
  const status = panel.querySelector('[data-viewer-context-status]');
  const editor = page.querySelector('[data-color-editor]');
  let current, toastTimer;
  const { open } = editor ? createPersonalColorEditor(editor, bindColorPicker, (saved, { original }) => {
    document.dispatchEvent(new CustomEvent('ycs:viewer-personal-color', { detail: saved }));
    if (original) {
      status.dataset.success = 'true';
      status.textContent = 'Color added to My Saved Colors.';
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        if (status.dataset.success) status.textContent = '';
        delete status.dataset.success;
      }, 4500);
    }
    if (window.parent !== window) window.parent.postMessage('ycs:personal-color-changed', location.origin);
  }) : {};
  function button(label, action) {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'ycs-color-combos-btn';
    node.textContent = label;
    node.addEventListener('click', action);
    return node;
  }
  let wardrobeData;
  let generation = 0;
  async function refreshItems() {
    if (!current || page.dataset.viewerWardrobe !== 'true') return;
    const request = ++generation;
    const list = panel.querySelector('[data-viewer-items]');
    const count = list.querySelector('[data-viewer-item-count]');
    const grid = list.querySelector('[data-viewer-item-grid]');
    list.hidden = false;
    try {
      wardrobeData ||= fetch('/apps/palette-data?action=wardrobes').then(async (response) => {
        if (!response.ok) throw new Error('Could not load items.');
        return response.json();
      });
      const data = await wardrobeData;
      if (request !== generation) return;
      const hex = current.hex.replace('#', '').toUpperCase();
      const items = new Map([...(data.unassignedItems || []), ...(data.wardrobes || []).flatMap((entry) => entry.items)].map((item) => [item.id, item]));
      const matching = [...items.values()].filter((item) => item.colors.some((color) => (color.hex || color.hexCode || '').replace('#', '').toUpperCase() === hex));
      count.textContent = `${matching.length} ${matching.length === 1 ? 'item' : 'items'}`;
      grid.replaceChildren(...matching.slice(0, 4).map((item) => {
        const preview = button('', () => document.dispatchEvent(new CustomEvent('ycs:edit-color-wardrobe-item', { detail: item })));
        const label = document.createElement('span');
        label.textContent = item.description;
        preview.innerHTML = garmentCardContent({ artwork: renderGarment(item, { fitted: true }), name: label.innerHTML,
          badge: item.wishlist ? '<small>Wish List</small>' : '' });
        return preview;
      }));
      const all = list.querySelector('a');
      all.hidden = matching.length <= 4;
      all.href = '/pages/my-wardrobes?collection=items&' + new URLSearchParams({ color: current.hex });
      if (!matching.length) grid.textContent = "You haven't added any items in this color yet.";
    } catch {
      wardrobeData = null;
      if (request === generation) grid.textContent = 'Could not load matching items.';
    }
  }
  document.addEventListener('ycs:viewer-color-changed', ({ detail }) => {
    current = detail;
    panel.hidden = false;
    status.textContent = '';
    delete status.dataset.success;
    controls.replaceChildren();
    overflow.replaceChildren();
    if (page.dataset.viewerWardrobe !== 'true') return;
    if (detail.id && page.dataset.personalView === 'true' && open) {
      controls.append(button('Edit Color', () => open(current)));
      const manage = document.createElement('details');
      manage.className = 'ycs-color-overflow';
      const label = document.createElement('summary');
      label.setAttribute('aria-label', 'Color options');
      label.title = 'Color options';
      label.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
      manage.append(label, button('Delete Color', async () => {
        if (!window.confirm('Remove this color from My Saved Colors?')) return;
        try {
          await personalColorsApi({}, { operation: 'delete', id: detail.id });
          if (window.parent !== window) window.parent.postMessage('ycs:personal-color-changed', location.origin);
          page.querySelector('#ycs-color-close').click();
        } catch (error) { status.textContent = error.message; }
      }));
      overflow.append(manage);
    } else if (palette && detail.paletteCode && detail.colorId && open && page.dataset.viewerWardrobe === 'true') {
      controls.append(button('Customize This Color', () => open(current, 'customize')));
    }
    refreshItems();
  });
  document.addEventListener('ycs:wardrobe-item-added', () => { wardrobeData = null; refreshItems(); });
  if (personal) {
    (async () => {
      let offset;
      do {
        const data = await personalColorsApi({ ...(offset ? { offset } : {}) });
        const match = data.colors.find((color) => color.id === personal);
        if (match) {
          document.dispatchEvent(new CustomEvent('ycs:viewer-personal-color', { detail: match }));
          return;
        }
        offset = data.offset;
      } while (offset);
      throw new Error('This saved color is no longer available.');
    })().catch((error) => {
      panel.hidden = false;
      status.textContent = error.message;
    });
  }
}
