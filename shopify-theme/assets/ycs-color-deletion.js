export const colorTrashIcon = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3m4 0-1 15H6L5 6m5 4v7m4-7v7"/></svg>';

export function indexColorUsage(data) {
  const byId = new Map(), byPaletteId = new Map();
  const paletteCodes = new Set();
  const items = new Map([...(data.unassignedItems || []), ...(data.wardrobes || []).flatMap((entry) => entry.items)].map((item) => [item.id, item]));
  const record = (map, key, item) => {
    if (!key) return;
    if (!map.has(key)) map.set(key, new Map());
    map.get(key).set(item.id, item);
  };
  for (const item of items.values()) for (const color of item.colors || []) {
    record(byId, color.personalColorId, item);
    if (!color.personalColorId && color.paletteColorId && color.paletteCode && color.identityKind !== 'snapshot') {
      record(byPaletteId, color.paletteColorId, item);
      paletteCodes.add(color.paletteCode.toUpperCase());
    }
  }
  return { byId, byPaletteId, paletteCodes };
}

const deletionKey = 'ycs:deleted-personal-color';
export function rememberColorDeletion(color) {
  try { sessionStorage.setItem(deletionKey, JSON.stringify({ id: color.id, name: color.name })); } catch { /* Optional return notification. */ }
}

export function takeColorDeletion() {
  try {
    const message = sessionStorage.getItem(deletionKey);
    sessionStorage.removeItem(deletionKey);
    return message ? JSON.parse(message) : null;
  } catch { return null; }
}

let toastTimer;
export function announceColorDeletion(color) {
  let notice = document.querySelector('[data-color-deletion-toast]');
  if (!notice) {
    notice = document.createElement('p');
    notice.dataset.colorDeletionToast = '';
    notice.setAttribute('role', 'status');
    document.body.append(notice);
  }
  notice.textContent = `${color.name || 'Color'} has been deleted.`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => notice.remove(), 4500);
}

export function createColorDeletion({ api, onDeleted, getItems, renderGarment }) {
  let dialog;
  async function open(color) {
    if (!color?.id || dialog?.open) return;
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.className = 'ycs-color-delete-dialog';
      dialog.setAttribute('aria-labelledby', 'ycs-color-delete-title');
      dialog.innerHTML = '<form method="dialog"><div class="ycs-color-delete-heading"><span data-delete-swatch aria-hidden="true"></span><h2 id="ycs-color-delete-title"></h2></div><p data-delete-message></p><div data-delete-items></div><p data-delete-status role="status"></p><div class="ycs-color-delete-actions"><button class="ycs-management-button ycs-management-button--secondary" type="submit" autofocus>Cancel</button><a class="ycs-management-button" hidden></a><button class="ycs-management-button ycs-color-delete-danger" type="button" hidden>Delete Color</button></div></form>';
      document.body.append(dialog);
    }
    const title = dialog.querySelector('h2');
    const message = dialog.querySelector('[data-delete-message]');
    const preview = dialog.querySelector('[data-delete-items]');
    const status = dialog.querySelector('[data-delete-status]');
    const cancel = dialog.querySelector('[type="submit"]');
    const confirm = dialog.querySelector('.ycs-color-delete-danger');
    const view = dialog.querySelector('a');
    const name = color.name || 'This color';
    let active = true;
    dialog.addEventListener('close', () => { active = false; }, { once: true });
    dialog.querySelector('[data-delete-swatch]').style.backgroundColor = color.hex;
    title.textContent = `Delete ${color.name || 'this color'}?`;
    message.textContent = '';
    preview.replaceChildren();
    status.textContent = 'Checking wardrobe usage...';
    cancel.textContent = 'Cancel';
    confirm.hidden = view.hidden = true;
    dialog.showModal();

    function showUsage(usage) {
      status.textContent = '';
      if (usage === 0) {
        message.textContent = 'This color is not used by any of your wardrobe items. It will be permanently removed from My Saved Colors.';
        confirm.hidden = false;
        return;
      }
      title.textContent = `${name} is in use`;
      message.textContent = `This color is used by ${usage === 1 ? 'one of your wardrobe items' : usage + ' of your wardrobe items'}. To delete this color, first change or remove it from the associated ${usage === 1 ? 'item' : 'items'}.`;
      confirm.hidden = true;
      cancel.textContent = 'Close';
      view.textContent = usage === 1 ? 'View Item' : 'View Items';
      view.href = '/pages/my-wardrobes?' + new URLSearchParams({ collection: 'items', personalColor: color.id });
      view.hidden = false;
      if (getItems && renderGarment) Promise.resolve().then(() => getItems(color)).then((items) => {
        if (!active || !dialog.open) return;
        preview.replaceChildren(...Array.from(items || []).slice(0, 4).map((item) => {
          const link = document.createElement('a');
          link.href = view.href;
          link.innerHTML = renderGarment(item, { fitted: true });
          const label = document.createElement('span');
          label.textContent = item.description;
          link.append(label);
          return link;
        }));
      }).catch(() => { /* The filtered item view still works. */ });
    }

    confirm.onclick = async () => {
      if (confirm.disabled) return;
      confirm.disabled = cancel.disabled = true;
      status.textContent = 'Deleting color...';
      const preventCancel = (event) => event.preventDefault();
      dialog.addEventListener('cancel', preventCancel);
      try {
        await api({}, { operation: 'delete', id: color.id });
        dialog.close();
        onDeleted(color);
      } catch (error) {
        if (error.result?.usage > 0) showUsage(error.result.usage);
        else status.textContent = error.message;
      } finally {
        confirm.disabled = cancel.disabled = false;
        dialog.removeEventListener('cancel', preventCancel);
      }
    };
    try {
      const { usage } = await api({ usageId: color.id });
      if (!Number.isInteger(usage) || usage < 0) throw new Error('Could not check wardrobe usage.');
      if (active && dialog.open) showUsage(usage);
    } catch (error) {
      if (active && dialog.open) status.textContent = error.message;
    }
  }
  return { open };
}
