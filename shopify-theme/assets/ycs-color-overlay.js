export function openColorOverlay(href, { onChange, onFavorite } = {}) {
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label', 'Color viewer');
  dialog.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;overflow:hidden';
  const frame = document.createElement('iframe');
  frame.title = 'Full-screen color viewer';
  frame.style.cssText = 'display:block;width:100%;height:100%;border:0';
  frame.src = href;
  const trigger = document.activeElement;
  const overflow = document.documentElement.style.overflow;
  let changed = false;
  const favoriteChanges = new Map();
  function receive(event) {
    if (event.origin !== location.origin || event.source !== frame.contentWindow) return;
    if (event.data === 'ycs:close-color-viewer') dialog.close();
    if (event.data === 'ycs:personal-color-changed') changed = true;
    if (event.data?.type === 'ycs:favorite-changed') favoriteChanges.set(event.data.hex, event.data);
  }
  dialog.addEventListener('close', () => {
    window.removeEventListener('message', receive);
    dialog.remove();
    document.documentElement.style.overflow = overflow;
    trigger?.focus({ preventScroll: true });
    if (changed) onChange?.();
    for (const favorite of favoriteChanges.values()) onFavorite?.(favorite);
  }, { once: true });
  dialog.append(frame);
  document.body.append(dialog);
  window.addEventListener('message', receive);
  dialog.showModal();
  document.documentElement.style.overflow = 'hidden';
}
