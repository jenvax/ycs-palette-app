function certificationCopy(block, diy, professional) {
  let cards = diy.parentElement;
  while (!cards.contains(professional)) cards = cards.parentElement;
  let trailing = [...cards.children];
  const lastCard = trailing.findLastIndex((child) => child.contains(diy) || child.contains(professional));
  trailing = trailing.slice(lastCard + 1);
  for (let row = cards; row !== block; row = row.parentElement) {
    for (let sibling = row.nextElementSibling; sibling; sibling = sibling.nextElementSibling) trailing.push(sibling);
  }
  const firstNote = trailing.findIndex((element) => /\bcertification\b/i.test(element.textContent));
  return firstNote < 0 ? [] : trailing.slice(firstNote).map((element) => element.cloneNode(true));
}

export function replaceTrainingOffer(content, template) {
  if (!content || !template) return false;
  const diy = content.querySelector('.ycs-training [data-ycs-training-cta="diy"]');
  const professional = content.querySelector('.ycs-training [data-ycs-training-cta="professional"]');
  if (!diy || !professional) return false;

  // The lesson body is Shopify page content. Replace only the block that
  // contains both tracked offers, not the parent containing the training media.
  for (let block = diy.parentElement; block && block !== content; block = block.parentElement) {
    if (!block.contains(professional)) continue;
    if (block.querySelector('iframe, video, audio, object, embed, [data-video], [data-video-id]')) break;
    if (!/your next step/i.test(block.textContent)) continue;
    const replacement = template.content.cloneNode(true);
    if (block.matches('.ycs-training')) replacement.firstElementChild.classList.add('ycs-training');
    const certification = certificationCopy(block, diy, professional);
    if (certification.length) {
      const note = content.ownerDocument.createElement('div');
      note.className = 'ycs-lesson-next__certification';
      note.append(...certification);
      replacement.firstElementChild.append(note);
    }
    block.replaceWith(replacement);
    return true;
  }
  return false;
}
