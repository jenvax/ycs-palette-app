import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filterPaletteColors } from '../shopify-theme/assets/ycs-my-colors.js';

const colors = [
  { name: 'Ivory', hex: '#FAF0DE', categories: ['Neutrals'] },
  { name: 'Fern', hex: '#336633', categories: ['Greens'] }
];

test('Favorites combines with search without replacing ordinary categories', () => {
  const favorites = new Set(['FAF0DE']);
  assert.deepEqual(filterPaletteColors(colors, '__favorites__', 'iv', favorites), [colors[0]]);
  assert.deepEqual(filterPaletteColors(colors, '__favorites__', 'fern', favorites), []);
  assert.deepEqual(filterPaletteColors(colors, 'Greens', '', favorites), [colors[1]]);
  assert.deepEqual(filterPaletteColors(colors, '', '336633', favorites), [colors[1]]);
});
