const pencil = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="m16 3 5 5L9 20l-6 1 1-6L16 3Zm-3 3 5 5"/></svg>';
const trash = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3m4 0-1 15H6L5 6m5 4v7m4-7v7"/></svg>';
const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

export function cardActionFooter({ name = '', edit = '', remove = '', editLabel = 'Edit', visible = true } = {}) {
  return `<div class="ycs-library-actions"${visible ? '' : ' aria-hidden="true"'}>${visible ? `
    <button type="button" data-card-edit ${edit} aria-label="${escape(editLabel + ' ' + name)}">${pencil}<span>${escape(editLabel)}</span></button>
    <button type="button" data-card-delete ${remove} aria-label="${escape('Delete ' + name)}" title="${escape('Delete ' + name)}">${trash}</button>` : ''}</div>`;
}

export function collectionCount(shown, total, noun) {
  const suffix = total === 1 ? noun : noun + 's';
  return `<p class="ycs-management-result-count" data-collection-count role="status">${shown === total ? `${total} ${suffix}` : `Showing ${shown} of ${total} ${suffix}`}</p>`;
}

export function managementSwatches(colors, { compact = false } = {}) {
  if (!colors.length) return '';
  return `<div class="ycs-management-swatches${compact ? ' ycs-management-swatches--compact' : ''}" data-responsive-swatches role="group" aria-label="Colors">
    ${colors.map(({ hex, name }) => /^#[0-9a-f]{6}$/i.test(hex) ?
      `<span data-management-swatch role="img" tabindex="0" aria-label="${escape(name || hex)}" title="${escape(name || hex)}" style="--swatch:${hex}"></span>` : '').join('')}
    <button type="button" data-swatch-overflow aria-expanded="false" hidden></button></div>`;
}

export function observeManagementSwatches(root) {
  const tracked = new Set();
  function size(row) {
    const dots = [...row.querySelectorAll('[data-management-swatch]')];
    const more = row.querySelector('[data-swatch-overflow]');
    const styles = getComputedStyle(row);
    const pitch = parseFloat(styles.getPropertyValue('--swatch-size')) + parseFloat(styles.columnGap);
    const width = row.clientWidth;
    if (!width || !pitch) return;
    const total = dots.length;
    const gap = parseFloat(styles.columnGap);
    const capacity = Math.floor((width + gap) / pitch);
    const visible = capacity >= total ? total : Math.max(0, Math.floor((width - 44) / pitch));
    const expanded = visible < total && more.getAttribute('aria-expanded') === 'true';
    dots.forEach((dot, index) => { dot.hidden = !expanded && index >= visible; });
    more.hidden = visible >= total;
    if (more.hidden) more.setAttribute('aria-expanded', 'false');
    const remainder = total - visible;
    more.textContent = expanded ? 'Less' : `+${remainder}`;
    more.setAttribute('aria-label', expanded ? 'Show fewer colors' : `Show ${remainder} more colors`);
  }
  const observer = new ResizeObserver((entries) => entries.forEach(({ target }) => size(target)));
  const register = () => {
    for (const row of tracked) if (!root.contains(row)) { observer.unobserve(row); tracked.delete(row); }
    for (const row of root.querySelectorAll('[data-responsive-swatches]')) if (!tracked.has(row)) {
      tracked.add(row);
      observer.observe(row);
      size(row);
    }
  };
  new MutationObserver((records) => {
    if (records.some(({ target }) => !target.closest?.('[data-responsive-swatches]'))) register();
  }).observe(root, { childList: true, subtree: true });
  root.addEventListener('click', (event) => {
    const more = event.target.closest('[data-swatch-overflow]');
    if (!more) return;
    more.setAttribute('aria-expanded', String(more.getAttribute('aria-expanded') !== 'true'));
    size(more.parentElement);
  });
  register();
}
