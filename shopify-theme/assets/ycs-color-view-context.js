import { announceColorDeletion, colorTrashIcon, createColorDeletion, rememberColorDeletion } from './ycs-color-deletion.js';
import { indexColorUsage, isIntentionalColor, paletteLabels } from './ycs-color-identity.js';
import { deriveWardrobeColors, readWardrobeColorScope, wardrobeColorScopeParams, wardrobeScopeLabel } from './ycs-wardrobe-color-scope.js?v=2';

export function startColorViewContext(page, { renderGarment, garmentCardContent, createPersonalColorEditor, personalColorsApi, bindColorPicker }) {
  const params = new URLSearchParams(location.search);
  const personal = params.get('personal');
  const fromColors = params.get('from') === 'my-colors';
  const palette = params.get('palette');
  const scope = params.has('wcOwnership') ? readWardrobeColorScope(params) : null;
  const snapshotKey = scope ? params.get('wcSnapshot') : '';
  if (!personal && !fromColors && !palette) return;
  page.dataset.viewerContext = 'account';
  const panel = page.querySelector('[data-viewer-context]');
  const controls = page.querySelector('[data-viewer-context-actions]');
  const deleteSlot = page.querySelector('[data-viewer-delete]');
  const status = panel.querySelector('[data-viewer-context-status]');
  const editor = page.querySelector('[data-color-editor]');
  let current, toastTimer;
  const { open } = editor ? createPersonalColorEditor(editor, bindColorPicker, (saved, { original }) => {
    wardrobeData = null;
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
  function wardrobeUsage() {
    return wardrobeData ||= fetch('/apps/palette-data?action=wardrobes').then(async (response) => {
      if (!response.ok) throw new Error('Could not load items.');
      const data = await response.json();
      return { data, index: indexColorUsage(data) };
    }).catch((error) => { wardrobeData = null; throw error; });
  }
  const deletion = createColorDeletion({ api: personalColorsApi, renderGarment,
    getItems: async (color) => (await wardrobeUsage()).index.byId.get(color.id)?.values(),
    onDeleted(color) {
      if (document.referrer && new URL(document.referrer).origin === location.origin) rememberColorDeletion(color);
      else announceColorDeletion(color);
      page.querySelector('#ycs-color-close').click();
    }
  });
  let generation = 0;
  async function refreshItems() {
    if (!current || page.dataset.viewerWardrobe !== 'true') return;
    const request = ++generation;
    const list = panel.querySelector('[data-viewer-items]');
    if (page.dataset.personalView !== 'true' && !current.colorId && !snapshotKey) {
      list.hidden = true;
      return;
    }
    const count = list.querySelector('[data-viewer-item-count]');
    const grid = list.querySelector('[data-viewer-item-grid]');
    list.hidden = false;
    try {
      const { data, index } = await wardrobeUsage();
      if (request !== generation) return;
      const personalView = page.dataset.personalView === 'true';
      const key = personalView ? 'saved:' + current.id : snapshotKey || 'palette:' + current.colorId;
      const scoped = scope ? deriveWardrobeColors(data, scope) : null;
      const associated = scoped ? scoped.shades.find((color) => color.key === key)?.associated
        : personalView ? index.byId.get(current.id) : index.byPaletteId.get(current.colorId);
      const matching = [...(associated?.values() || [])];
      const scopeLabel = list.querySelector('[data-viewer-item-scope]');
      if (scopeLabel) scopeLabel.textContent = scoped ? wardrobeScopeLabel(scoped.name, scope.ownership) : '';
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
      all.hidden = scoped ? !matching.length : matching.length <= 4;
      const filter = scoped ? { wcMatch: key, ...wardrobeColorScopeParams(scope) }
        : personalView ? { personalColor: current.id } : { paletteColor: current.colorId };
      all.href = '/pages/my-wardrobes?collection=items&' + new URLSearchParams(filter);
      if (!matching.length) grid.textContent = scoped ? 'No items in this color match the selected wardrobe and ownership filter.' : "You haven't added any items in this color yet.";
    } catch {
      wardrobeData = null;
      if (request === generation) grid.textContent = 'Could not load matching items.';
    }
  }
  document.addEventListener('ycs:viewer-color-changed', ({ detail }) => {
    current = detail;
    const sourceLabel = page.querySelector('[data-viewer-source]');
    sourceLabel.textContent = page.dataset.personalView === 'true'
      ? isIntentionalColor(detail) ? 'Custom Color' : 'Saved Color'
      : detail.colorId && paletteLabels[detail.paletteCode] ? paletteLabels[detail.paletteCode] + ' Digital Color Palette'
        : snapshotKey ? 'Wardrobe Color' : '';
    panel.hidden = false;
    status.textContent = '';
    delete status.dataset.success;
    controls.replaceChildren();
    deleteSlot.replaceChildren();
    const personalView = page.dataset.personalView === 'true';
    const hasWardrobe = page.dataset.viewerWardrobe === 'true';
    const paletteCode = detail.paletteCode?.trim().toUpperCase();
    const ownsPalette = page.dataset.paletteAccess?.split(',').some((tag) => tag.trim() === paletteCode);
    if (personalView && detail.id && open && hasWardrobe) {
      controls.append(button('Edit Color', () => open(current)));
      const trash = button('', () => deletion.open(detail));
      trash.className = 'ycs-color-trash';
      trash.title = 'Delete Color';
      trash.setAttribute('aria-label', 'Delete Color');
      trash.innerHTML = colorTrashIcon;
      deleteSlot.append(trash);
    } else if (!personalView && palette && paletteCode && ownsPalette && detail.colorId && open) {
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
