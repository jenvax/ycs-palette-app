export function garmentCardContent({ artwork, name, badge = '', colors = '', marker = '' }) {
  return `<span class="ycs-item-card-art" aria-hidden="true">${artwork}${marker}</span>
    <span class="ycs-item-card-name">${name}${badge}</span>${colors}`;
}

export function managementEmptyState({ title, description, action, reassurance, artwork }) {
  return `<section class="ycs-management-empty${artwork ? ' ycs-management-empty--illustrated' : ''}">
    <div><h2>${title}</h2><p>${description}</p>
      ${action ? `<div class="ycs-management-empty__actions">${action}</div>` : ''}
      ${reassurance ? `<p class="ycs-management-empty__note">${reassurance}</p>` : ''}
    </div>
    ${artwork ? `<div class="ycs-management-empty__art" aria-hidden="true">${artwork}</div>` : ''}
  </section>`;
}
