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
    block.replaceWith(replacement);
    return true;
  }
  return false;
}
