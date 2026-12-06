export function startMyColors(bindColorPicker) {
  const root = document.querySelector('[data-my-colors]');
  const search = root?.querySelector('[data-color-search]');
  if (!search) return;
  const status = root.querySelector('[data-color-status]');
  const results = root.querySelector('[data-color-results]');
  const more = root.querySelector('[data-more-colors]');
  const empty = root.querySelector('[data-empty-colors]');
  const editor = root.querySelector('[data-color-editor]');
  const form = editor.querySelector('form');
  const editorStatus = editor.querySelector('[data-editor-status]');
  const syncPicker = bindColorPicker(form.elements.hex);
  let offset, editing, generation = 0;
  async function api(params, data) {
    const response = await fetch('/apps/palette-data?' + new URLSearchParams({ action: 'personalColors', ...params }), data ? {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
    } : {});
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not load My Colors.');
    return result;
  }
  function open(color) {
    editing = color;
    form.elements.hex.value = color?.hex || '#1B2A44';
    syncPicker();
    form.elements.name.value = color?.name || '';
    editorStatus.textContent = '';
    editor.showModal();
  }
  async function load(append = false) {
    const current = ++generation;
    if (!append) results.replaceChildren();
    more.hidden = true;
    empty.hidden = true;
    status.textContent = 'Loading colors...';
    try {
      const result = await api({ q: search.elements.q.value, sort: search.elements.sort.value, ...(append && offset ? { offset } : {}) });
      if (current !== generation) return;
      offset = result.offset;
      more.hidden = !offset;
      for (const color of result.colors) {
        const li = document.createElement('li');
        const chip = document.createElement('span');
        chip.style.backgroundColor = color.hex;
        chip.setAttribute('aria-hidden', 'true');
        const label = document.createElement('div');
        label.textContent = [color.name, color.hex].filter(Boolean).join(' ');
        li.append(chip, label);
        for (const action of ['Edit', 'Delete']) {
          const button = document.createElement('button');
          button.textContent = action;
          button.setAttribute('aria-label', action + ' ' + label.textContent);
          button.addEventListener('click', async () => {
            if (action === 'Edit') return open(color);
            if (!window.confirm('Remove this shade from My Colors? Existing wardrobe items will not change.')) return;
            button.disabled = true;
            try {
              await api({}, { operation: 'delete', id: color.id });
              await load();
            } catch (error) { status.textContent = error.message; }
            finally { button.disabled = false; }
          });
          li.append(button);
        }
        results.append(li);
      }
      empty.hidden = Boolean(results.children.length || search.elements.q.value.trim());
      status.textContent = results.children.length || !empty.hidden ? '' : 'No matching colors.';
    } catch (error) {
      if (current === generation) { status.textContent = error.message; more.hidden = !append; }
    }
  }
  search.addEventListener('submit', (event) => { event.preventDefault(); load(); });
  search.elements.sort.addEventListener('change', () => load());
  more.addEventListener('click', () => load(true));
  root.querySelector('[data-add-color]').addEventListener('click', () => open());
  root.querySelector('[data-first-color]').addEventListener('click', () => open());
  root.querySelector('[data-cancel-color]').addEventListener('click', () => editor.close());
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = event.submitter;
    if (button.disabled) return;
    button.disabled = true;
    editorStatus.textContent = 'Saving color...';
    try {
      await api({}, { operation: editing ? 'edit' : 'custom', id: editing?.id, hex: form.elements.hex.value, name: form.elements.name.value });
      editor.close();
      await load();
    } catch (error) { editorStatus.textContent = error.message; }
    finally { button.disabled = false; }
  });
  load();
}
