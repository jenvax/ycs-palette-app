import { paletteLabels } from './ycs-color-identity.js';

export const introductionChoices = { confirm: 'Confirm DIY Results', refine: 'Refine DIY Results', different: 'Recommend a Different Color Type' };
export const evaluationFields = ['introduction', 'depth', 'undertone', 'chroma', 'notes'];
export const oliveChroma = 'Your olive skin tone needs some clarity in your colors. Your colors should be clear, not dusty or muted. They should have some presence, not pale or icy. Your colors will have some brightness but they will not necessarily be super bright, sharp or neon.';
const depths = { L: 'Light', M: 'Medium', D: 'Deep' };
const depthCopy = {
  Light: 'Your overall coloring is light. The combination of your skin, eyes and hair creates a naturally light appearance. Lighter colors tend to be more harmonious with your natural coloring, while very deep colors may feel visually overpowering.',
  Medium: 'Your overall coloring is medium. Your darkest natural feature is medium in depth - not super light or dark. Colors with a medium level of depth tend to complement your natural coloring without overwhelming your features.',
  Deep: 'Your overall coloring is deep. The depth present in your natural features allows you to wear richer, deeper colors harmoniously.'
};
const undertoneCopy = {
  Warm: 'Your coloring is most harmonious with warm colors. During my evaluation, I compared warm and cool colors against your complexion to determine which color temperature best complements your natural coloring.',
  Cool: 'Your coloring is most harmonious with cool colors. During my evaluation, I compared warm and cool colors against your complexion to determine which color temperature best complements your natural coloring.',
  Olive: 'Your coloring is most harmonious with the Your Color Style olive color palette. Olive skin has unique color characteristics that can make traditional warm and cool color comparisons more challenging.'
};
const chromaCopy = {
  Clear: 'Your natural coloring is most harmonious with clear colors. During my evaluation, I compared clear and soft colors to determine which best complements your natural features. Clear colors can still appear soft when they have white or black added to them. However, your palette also includes some sharper colors that you will not find in a soft color palette.',
  Soft: 'Your natural coloring is most harmonious with soft colors. During my evaluation, I compared clear and soft colors to determine which best complements your natural features. Soft colors can appear soft when they have white or black added to them. They can also be softened with gray. Most importantly, your color palette does not include sharp or overly bright colors as these will overpower you.'
};
const previousDepthCopy = 'Your overall coloring is medium. Your natural features create a balance between light and deep coloring. Colors with a medium level of depth tend to complement your natural coloring without overwhelming your features.';
const previousChromaCopy = ['clear', 'soft'].map((trait) => `Your natural coloring is most harmonious with ${trait} colors. During my evaluation, I compared clear and soft colors to determine which level of color intensity best complements your natural features.`);

// Use the existing palette code taxonomy, not the display names.
export function professionalTraits(code) {
  if (!Object.hasOwn(paletteLabels, code)) return null;
  const olive = code.match(/^([LMD])O$/);
  if (olive) return { depth: depths[olive[1]], undertone: 'Olive', chroma: 'Clear' };
  const match = code.match(/^([CS])([WC])([LMD])G?$/);
  return match && { depth: depths[match[3]], undertone: match[2] === 'W' ? 'Warm' : 'Cool', chroma: match[1] === 'C' ? 'Clear' : 'Soft' };
}

export function evaluationTemplates(code, variant, { firstName, diyName } = {}) {
  const traits = professionalTraits(code);
  if (!traits) return {};
  const name = paletteLabels[code];
  const intro = {
    confirm: `I'm happy to confirm that you correctly identified your color type as ${name}! Your observations were consistent with what I observed during my professional evaluation.\n\nHere's what I discovered about your natural coloring.`,
    refine: `You did a wonderful job identifying several important characteristics of your natural coloring. After completing my professional evaluation, I recommend ${name} rather than ${diyName || 'your initial DIY result'}.\n\nHere's why I recommend this refinement to your color type.`,
    different: `After evaluating your natural coloring and comparing different colors against your photo, I recommend ${name}. While this differs from your initial DIY results, I'd like to explain the characteristics of your coloring that led me to this recommendation.\n\nHere's what I observed during your professional review.`
  };
  const greeting = firstName ? `Hi ${firstName},` : 'Hello,';
  return {
    introduction: Object.hasOwn(intro, variant) ? `${greeting}\n\nThank you for submitting your DIY Color Analysis for professional review! I've carefully reviewed your photos, the information you provided about your natural coloring, and your DIY Color Analysis results.\n\n${intro[variant]}` : '',
    depth: depthCopy[traits.depth],
    undertone: undertoneCopy[traits.undertone],
    chroma: traits.undertone === 'Olive' ? oliveChroma : chromaCopy[traits.chroma]
  };
}

export function normalizeEvaluation(input = {}) {
  const clean = (value) => typeof value === 'string' ? value.trim().slice(0, 4000) : '';
  return { variant: Object.hasOwn(introductionChoices, input?.variant) ? input.variant : '',
    ...Object.fromEntries(evaluationFields.map((key) => [key, clean(input?.[key])])) };
}

export function evaluationErrors(code, evaluation) {
  const errors = {};
  const normalize = (value) => value?.trim().replace(/\s+/g, ' ').replace(/[.!?]+$/, '').toLowerCase();
  if (!professionalTraits(code)) errors.code = 'Choose a valid digital palette.';
  if (!evaluation.variant) errors.variant = 'Select an introduction variation.';
  const starters = { depth: [...Object.values(depthCopy), previousDepthCopy], undertone: Object.values(undertoneCopy),
    chroma: [...Object.values(chromaCopy), oliveChroma, ...previousChromaCopy] };
  for (const key of evaluationFields) {
    const value = evaluation[key] || '';
    if (!value && key !== 'notes') errors[key] = 'Complete this explanation.';
    else if (/\[[^\]]+\]|\{\{[^}]+\}\}/.test(value)) errors[key] = 'Remove any template placeholders.';
    else if (starters[key]?.some((starter) => normalize(value) === normalize(starter))) errors[key] = 'Add your own observations to the starter copy.';
  }
  return errors;
}

export function evaluationSections(findings) {
  const { evaluation, depth, undertone, chroma } = findings;
  if (!evaluation) return null;
  return [[null, evaluation.introduction], ['Depth: ' + depth, evaluation.depth],
    ['Undertone: ' + undertone, evaluation.undertone], ['Chroma: ' + chroma, evaluation.chroma],
    ['Additional Notes', evaluation.notes]].filter(([, value]) => value);
}
