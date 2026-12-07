import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveWardrobeColors, readWardrobeColorScope, wardrobeColorViewerParams } from '../shopify-theme/assets/ycs-wardrobe-color-scope.js';

const ivory = { name: 'Ivory', hex: '#FDFCEC', paletteColorId: 'cwm-ivory', paletteCode: 'CWM' };
const custom = { name: 'My Ivory', hex: ivory.hex, personalColorId: 'custom-ivory' };
const legacy = { name: 'Old Ivory', hex: ivory.hex, identityKind: 'snapshot' };
const coat = { id: 'coat', colors: [ivory, ivory, custom] };
const scarf = { id: 'scarf', colors: [ivory], wishlist: true };
const shoes = { id: 'shoes', colors: [legacy, legacy] };
const data = {
  wardrobes: [{ id: 'winter', name: 'Winter', items: [coat, scarf] }, { id: 'work', items: [coat] }],
  unassignedItems: [shoes],
};
const get = (query = '') => deriveWardrobeColors(data, readWardrobeColorScope(new URLSearchParams(query)));

test('counts distinct items per color identity without merging snapshots or equal HEX values', () => {
  const result = get();
  assert.equal(result.items.length, 2);
  assert.equal(result.totalAssociations, 4);
  assert.deepEqual(result.shades.map(({ key, associated }) => [key, associated.size]), [
    ['snapshot:slot:shoes:0', 1], ['snapshot:slot:shoes:1', 1],
    ['palette:cwm-ivory', 1], ['saved:custom-ivory', 1],
  ]);
});

test('applies wardrobe and ownership to usage and forwards scope to the viewer', () => {
  const scope = readWardrobeColorScope(new URLSearchParams('wcWardrobe=winter&wcOwnership=all'));
  const result = deriveWardrobeColors(data, scope);
  assert.equal(result.name, 'Winter');
  assert.equal(result.shades[0].associated.size, 2);
  assert.equal(result.shades[1].associated.size, 1);
  assert.deepEqual(get('wcWardrobe=winter&wcOwnership=wishlist').items.map(({ id }) => id), ['scarf']);
  assert.equal(get('wcWardrobe=missing').items.length, 0);
  const params = wardrobeColorViewerParams(result.shades[0], scope);
  assert.equal(params.get('colorId'), 'cwm-ivory');
  assert.equal(params.get('wcWardrobe'), 'winter');
  assert.equal(params.get('wcOwnership'), 'all');
});

test('unassigned is a named scope and stays scoped in the snapshot viewer', () => {
  const scope = readWardrobeColorScope(new URLSearchParams('wcWardrobe=unassigned'));
  const result = deriveWardrobeColors(data, scope);
  assert.equal(result.name, 'Unassigned Items');
  assert.deepEqual(result.items.map(({ id }) => id), ['shoes']);
  assert.equal(wardrobeColorViewerParams(result.shades[0], scope).get('wcWardrobe'), 'unassigned');
  assert.equal(get('wcWardrobe=unassigned&wcOwnership=wishlist').items.length, 0);
});
